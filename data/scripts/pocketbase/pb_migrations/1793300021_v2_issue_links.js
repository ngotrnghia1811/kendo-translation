/// <reference path="../pb_data/types.d.ts" />

// Unit VW153 (Q-A 3:29.6 L2 to L5 and 3:29.7). A link adds an open issue without an account.
// The create rule verifies the key for the same record as the sender ID and name. Read and resolve rules do not change.
const STAFF_CREATE =
    '@request.auth.id != "" && (@request.auth.role = "translator" || @request.auth.role = "admin") && @request.body.user = @request.auth.id' +
    ' && @request.body.state = "open" && @request.body.resolve_note:isset = false';
const ACTIVE_LINK =
    '@request.headers.x_kendo_view_key != "" && @collection.view_links:sender.key ?= @request.headers.x_kendo_view_key' +
    ' && @collection.view_links:sender.off ?= false && (@collection.view_links:sender.ends ?= "" || @collection.view_links:sender.ends ?> @now)';
const LINK_CREATE =
    '@request.auth.id = "" && @request.body.user:isset = false && @request.body.id:isset = false' +
    ' && @request.body.created:isset = false && @request.body.updated:isset = false' +
    ' && @request.body.state = "open" && @request.body.resolve_note:isset = false' +
    ' && @request.body.sender_role = "link visitor" && @request.body.viewed_as:isset = false' +
    ' && @request.body.issue_link_id != "" && @collection.view_links:sender.id ?= @request.body.issue_link_id' +
    ' && @collection.view_links:sender.name ?= @request.body.link_name && ' + ACTIVE_LINK;
const CREATE_RULE = '(' + STAFF_CREATE +
    ' && @request.body.issue_link_id:isset = false && @request.body.link_name:isset = false' +
    ' && (@request.body.sender_role:isset = false || @request.body.sender_role = @request.auth.role)) || (' + LINK_CREATE + ')';
const SENDER_RULE = ACTIVE_LINK + ' && @collection.view_links:sender.id ?= id';
const SENDER_NAME = "issue_link_sender";
const PICTURE_MAX = 4000000;
const TEXT_FIELDS = { issue_link_id: 15, link_name: 120, sender_role: 20, viewed_as: 20 };

// One row per link. The date is fixed PST (UTC-8), not the local time of the host.
const QUOTA_SCHEMA = `CREATE TABLE IF NOT EXISTS _v2_issue_link_quota (
    link_id TEXT PRIMARY KEY NOT NULL, pst_day TEXT NOT NULL, sent INTEGER NOT NULL
)`;
const SENDER_QUERY = `SELECT l.id, l.name, CAST(COALESCE(q.sent, 0) AS INTEGER) AS sent_today
FROM view_links l LEFT JOIN _v2_issue_link_quota q ON q.link_id = l.id AND q.pst_day = date('now', '-8 hours')`;

// The quota and the insert use the same SQLite write. A refused insert changes neither record nor quota.
// Deletes do not give reports back to a link. The next day replaces the link's old count.
const QUOTA_TRIGGER = `CREATE TRIGGER IF NOT EXISTS _v2_issue_link_insert AFTER INSERT ON visual_issues
WHEN NEW.issue_link_id <> '' BEGIN
    SELECT RAISE(ABORT, 'Issue sender is not active') WHERE NOT EXISTS (
        SELECT 1 FROM view_links l WHERE l.id = NEW.issue_link_id AND l.off = 0
        AND (l.ends = '' OR julianday(l.ends) > julianday('now')) AND l.name = NEW.link_name
        AND instr(NEW.page_url, l.key) = 0 AND instr(NEW.comment, l.key) = 0
        AND instr(NEW.theme, l.key) = 0 AND instr(NEW.link_name, l.key) = 0
    );
    SELECT RAISE(ABORT, 'Issue quota reached') FROM _v2_issue_link_quota
        WHERE link_id = NEW.issue_link_id AND pst_day = date('now', '-8 hours') AND sent >= 20;
    INSERT INTO _v2_issue_link_quota(link_id, pst_day, sent) VALUES (NEW.issue_link_id, date('now', '-8 hours'), 1)
        ON CONFLICT(link_id) DO UPDATE SET sent = CASE WHEN pst_day = excluded.pst_day THEN sent + 1 ELSE 1 END,
            pst_day = excluded.pst_day;
END`;

function find(app, name) {
    try { return app.findCollectionByNameOrId(name); } catch { return null; }
}

migrate((app) => {
    const issues = app.findCollectionByNameOrId("visual_issues");
    const prior = String(issues.createRule);
    if (prior !== STAFF_CREATE && prior !== CREATE_RULE) throw new Error("Unexpected visual issues create rule.");
    for (const [name, max] of Object.entries(TEXT_FIELDS)) {
        if (!issues.fields.getByName(name)) issues.fields.add(new TextField({ name, max }));
    }
    issues.fields.getByName("user").required = false;
    issues.fields.getByName("picture").maxSize = PICTURE_MAX;
    issues.createRule = CREATE_RULE;
    app.save(issues);
    app.db().newQuery(QUOTA_SCHEMA).execute();
    app.db().newQuery(QUOTA_TRIGGER).execute();

    // This view exposes only the current link's sender facts. It has no write rule or key field.
    const sender = find(app, SENDER_NAME) ?? new Collection({ name: SENDER_NAME, type: "view" });
    sender.viewQuery = SENDER_QUERY;
    sender.listRule = SENDER_RULE;
    app.save(sender);
}, (app) => {
    // Soft down: stop link sends and sender reads. Keep reports, added fields and counts.
    const issues = app.findCollectionByNameOrId("visual_issues");
    const prior = String(issues.createRule);
    if (prior !== STAFF_CREATE && prior !== CREATE_RULE) throw new Error("Unexpected visual issues create rule.");
    issues.createRule = STAFF_CREATE;
    issues.fields.getByName("picture").maxSize = 5242880;
    app.save(issues);
    const sender = find(app, SENDER_NAME);
    if (sender) {
        sender.listRule = null;
        app.save(sender);
    }
});

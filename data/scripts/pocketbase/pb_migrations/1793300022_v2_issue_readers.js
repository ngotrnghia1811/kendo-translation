/// <reference path="../pb_data/types.d.ts" />

// Unit VW167 (Q-A 3:99.5 row 1, Q-A 5:1.7). An approved reader can send a visual issue.
// Only the staff part of the create rule changes. The link part, the sender_role check, and the read, update and delete rules stay as they are.
// A reader must have approved = true. A reader that waits for approval gets no insert.
const OLD_STAFF_CREATE =
    '@request.auth.id != "" && (@request.auth.role = "translator" || @request.auth.role = "admin") && @request.body.user = @request.auth.id' +
    ' && @request.body.state = "open" && @request.body.resolve_note:isset = false';
const NEW_STAFF_CREATE =
    '@request.auth.id != "" && (@request.auth.role = "translator" || @request.auth.role = "admin" || (@request.auth.role = "reader" && @request.auth.approved = true))' +
    ' && @request.body.user = @request.auth.id && @request.body.state = "open" && @request.body.resolve_note:isset = false';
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
const ruleOf = (staff) => '(' + staff +
    ' && @request.body.issue_link_id:isset = false && @request.body.link_name:isset = false' +
    ' && (@request.body.sender_role:isset = false || @request.body.sender_role = @request.auth.role)) || (' + LINK_CREATE + ')';
const OLD_RULE = ruleOf(OLD_STAFF_CREATE);
const NEW_RULE = ruleOf(NEW_STAFF_CREATE);

migrate((app) => {
    const issues = app.findCollectionByNameOrId("visual_issues");
    if (String(issues.createRule) !== OLD_RULE) throw new Error("Unexpected visual issues create rule.");
    issues.createRule = NEW_RULE;
    app.save(issues);
}, (app) => {
    const issues = app.findCollectionByNameOrId("visual_issues");
    if (String(issues.createRule) !== NEW_RULE) throw new Error("Unexpected visual issues create rule.");
    issues.createRule = OLD_RULE;
    app.save(issues);
});

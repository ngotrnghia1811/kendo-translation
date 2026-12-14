/// <reference path="../pb_data/types.d.ts" />

// VW175: whole-book flags and the earlier ED versions of an open Reader page.
const READ_OK = '@request.auth.id != "" && (@request.auth.approved = true || @request.auth.role = "translator" || @request.auth.role = "admin")';
const LINK_OK =
    '@request.headers.x_kendo_view_key != "" && @collection.view_links:l.key ?= @request.headers.x_kendo_view_key && @collection.view_links:l.off ?= false' +
    ' && (@collection.view_links:l.ends ?= "" || @collection.view_links:l.ends ?> @now)';
const READ = "(" + READ_OK + ") || (" + LINK_OK + ")";
const ADMIN_ONLY = '@request.auth.role = "admin"';
const created = { name: "created", type: "autodate", onCreate: true, onUpdate: false };
const updated = { name: "updated", type: "autodate", onCreate: true, onUpdate: true };

function collectionOf(app, name) {
    try {
        return app.findCollectionByNameOrId(name);
    } catch (_) {
        return null;
    }
}

migrate((app) => {
    if (!collectionOf(app, "book_flags")) {
        const usersId = app.findCollectionByNameOrId("users").id;
        app.save(new Collection({
            type: "base",
            name: "book_flags",
            listRule: READ,
            viewRule: READ,
            createRule: ADMIN_ONLY,
            updateRule: ADMIN_ONLY,
            deleteRule: ADMIN_ONLY,
            fields: [
                { name: "book", type: "text", required: true, max: 200 },
                ...["ed0", "ed1", "ed2", "ed3", "placeholder", "image", "human"].map((name) => ({ name, type: "bool" })),
                { name: "updated_by", type: "relation", collectionId: usersId, maxSelect: 1, cascadeDelete: false },
                created, updated,
            ],
            indexes: ["CREATE UNIQUE INDEX idx_book_flags_book ON book_flags (book)"],
        }));
    }
    if (!collectionOf(app, "reader_page_stages")) {
        app.save(new Collection({
            type: "base",
            name: "reader_page_stages",
            listRule: READ,
            viewRule: READ,
            createRule: null,
            updateRule: null,
            deleteRule: null,
            fields: [
                { name: "page_id", type: "text", required: true },
                { name: "stage", type: "select", required: true, maxSelect: 1, values: ["ed0", "ed1", "ed2"] },
                { name: "run_id", type: "text", required: true },
                { name: "rows", type: "json", maxSize: 5242880 },
                { name: "extras", type: "json", maxSize: 5242880 },
                created, updated,
            ],
            indexes: [
                "CREATE UNIQUE INDEX idx_reader_stages_page_stage ON reader_page_stages (page_id, stage)",
                "CREATE INDEX idx_reader_stages_page ON reader_page_stages (page_id)",
            ],
        }));
    }
}, (app) => {
    for (const name of ["reader_page_stages", "book_flags"]) {
        const collection = collectionOf(app, name);
        if (collection && app.countRecords(name) === 0) app.delete(collection);
    }
});

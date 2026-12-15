/// <reference path="../pb_data/types.d.ts" />

// VW176: S2 writes one status snapshot per book. Only Admins read it.
const ADMIN_ONLY = '@request.auth.role = "admin"';

function collectionOf(app) {
    try {
        return app.findCollectionByNameOrId("book_status");
    } catch (_) {
        return null;
    }
}

migrate((app) => {
    if (collectionOf(app)) return;
    app.save(new Collection({
        type: "base",
        name: "book_status",
        listRule: ADMIN_ONLY,
        viewRule: ADMIN_ONLY,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
            { name: "book", type: "text", required: true, max: 200 },
            { name: "snapshot_utc", type: "text", required: true, max: 32 },
            { name: "group", type: "text", max: 80 },
            { name: "label", type: "text", max: 200 },
            { name: "symbol", type: "text", max: 16 },
            { name: "progress", type: "text", max: 200 },
            { name: "pages_done", type: "number", onlyInt: true },
            { name: "pages_total", type: "number", onlyInt: true },
            { name: "page_time", type: "text", max: 80 },
            { name: "last_error", type: "json", maxSize: 1048576 },
            { name: "runs", type: "json", maxSize: 1048576 },
            { name: "created", type: "autodate", onCreate: true, onUpdate: false },
            { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: ["CREATE UNIQUE INDEX idx_book_status_book ON book_status (book)"],
    }));
}, (app) => {
    const collection = collectionOf(app);
    if (collection && app.countRecords("book_status") === 0) app.delete(collection);
});

/// <reference path="../pb_data/types.d.ts" />

// VW152: pins and the sort choice belong to the signed-in account.
const READ_OK = '@request.auth.id != "" && (@request.auth.approved = true || @request.auth.role = "translator" || @request.auth.role = "admin")';
const OWN_OK = READ_OK + ' && user = @request.auth.id';
const CREATE_OWN = READ_OK + ' && @request.body.user = @request.auth.id';

function readerPins(app) {
    try {
        return app.findCollectionByNameOrId("reader_pins");
    } catch (_) {
        return null;
    }
}

migrate((app) => {
    if (!readerPins(app)) {
        app.save(new Collection({
            type: "base",
            name: "reader_pins",
            listRule: OWN_OK,
            viewRule: OWN_OK,
            createRule: CREATE_OWN,
            updateRule: null,
            deleteRule: OWN_OK,
            fields: [
                { name: "user", type: "relation", required: true, collectionId: app.findCollectionByNameOrId("users").id, maxSelect: 1, cascadeDelete: true },
                { name: "item_id", type: "text", required: true, max: 200, pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$" },
                { name: "created", type: "autodate", onCreate: true, onUpdate: false },
                { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
            ],
            indexes: ["CREATE UNIQUE INDEX idx_reader_pins_user_item ON reader_pins (user, item_id)"],
        }));
    }
    const settings = app.findCollectionByNameOrId("user_settings");
    if (!settings.fields.getByName("book_sort")) {
        settings.fields.add(new SelectField({ name: "book_sort", maxSelect: 1, values: ["default", "title", "author", "translated"] }));
        app.save(settings);
    }
}, (app) => {
    const pins = readerPins(app);
    if (pins && app.countRecords("reader_pins") === 0) {
        app.delete(pins);
    }
    const settings = app.findCollectionByNameOrId("user_settings");
    if (settings.fields.getByName("book_sort") && app.countRecords("user_settings", $dbx.exp("book_sort != ''")) === 0) {
        settings.fields.removeByName("book_sort");
        app.save(settings);
    }
});

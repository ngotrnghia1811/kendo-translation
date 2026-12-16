/// <reference path="../pb_data/types.d.ts" />

// VW182: whole-book flags and plain Japanese rows for TS_0 to TS_2.
const TS = ["ts0", "ts1", "ts2"];

migrate((app) => {
    const flags = app.findCollectionByNameOrId("book_flags");
    const missing = TS.filter((key) => !flags.fields.getByName(key));
    if (missing.length) {
        for (const name of missing) flags.fields.add(new BoolField({ name }));
        app.save(flags);
    }
    const stages = app.findCollectionByNameOrId("reader_page_stages");
    const stage = stages.fields.getByName("stage");
    const added = TS.filter((key) => !stage.values.includes(key));
    if (added.length) {
        stage.values = [...stage.values, ...added];
        app.save(stages);
    }
}, (app) => {
    const flags = app.findCollectionByNameOrId("book_flags");
    const fields = TS.filter((key) => flags.fields.getByName(key));
    const stages = app.findCollectionByNameOrId("reader_page_stages");
    const stage = stages.fields.getByName("stage");
    if (app.countRecords("reader_page_stages", $dbx.exp("stage IN ('ts0','ts1','ts2')")) > 0) return;
    if (fields.length && app.countRecords("book_flags", $dbx.exp(fields.map((key) => `${key} = 1`).join(" OR "))) > 0) return;

    if (fields.length) {
        for (const key of fields) flags.fields.removeByName(key);
        app.save(flags);
    }
    const values = stage.values.filter((key) => !TS.includes(key));
    if (values.length !== stage.values.length) {
        stage.values = values;
        app.save(stages);
    }
});

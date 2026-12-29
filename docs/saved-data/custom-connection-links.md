# Links between custom connections

This computer keeps links between its custom API connections and a work computer's own in the `custom-links` settings row (`SettingsStore.setCustomLinks`),
and the work computer keeps the inverse in `custom-links.json` under its data folder (`customLinkMirrorFile`,
its one writer;
docs/custom-api.md,
"Linked connections").
Neither exists before a link is saved, and an older build reads neither, so it moves a task by exact provider and model ids.
The format revision stays at 1.

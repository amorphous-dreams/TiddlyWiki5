/*\
title: test-back-indexer-shadows.js
type: application/javascript
tags: [[$:/tags/test-spec]]

Tests shadow sources and configurable system sources in the core back-indexer.

\*/
"use strict";

describe("Back-indexer shadow and system sources", function() {
	var configTitle = "$:/config/BackIndexer/IncludeSystemTitles",
		pluginTitle = "$:/plugins/test/back-indexer-shadows";

	function makeWiki() {
		return new $tw.Wiki({enableIndexers: ["BackIndexer"]});
	}

	function installPlugin(wiki,title,tiddlers,priority) {
		wiki.addTiddler({title: title, type: "application/json", "plugin-type": "plugin",
			"plugin-priority": priority || "1", text: JSON.stringify({tiddlers: tiddlers})});
		wiki.readPluginInfo([title]);
		wiki.registerPluginTiddlers("plugin",[title]);
		wiki.unpackPluginTiddlers();
	}

	it("keeps the unindexed backlinks scan consistent with the source policy", function() {
		var wiki = new $tw.Wiki({enableIndexers: []});
		installPlugin(wiki,pluginTitle,{
			ShadowSource: {text: "[[Target]]"},
			"$:/ShadowSource": {text: "[[Target]]"}
		});
		expect(wiki.getTiddlerBacklinks("Target")).toEqual(["ShadowSource"]);
		wiki.addTiddler({title: configTitle, text: "yes"});
		expect(wiki.getTiddlerBacklinks("Target").sort()).toEqual(["$:/ShadowSource","ShadowSource"]);
		wiki.addTiddler({title: "ShadowSource", text: ""});
		expect(wiki.getTiddlerBacklinks("Target")).toEqual(["$:/ShadowSource"]);
		wiki.deleteTiddler("ShadowSource");
		wiki.deleteTiddler(configTitle);
		expect(wiki.getTiddlerBacklinks("Target")).toEqual(["ShadowSource"]);
	});

	["backlinks","backtranscludes"].forEach(function(operator) {
		describe(operator, function() {
			function text(target) {
				return operator === "backlinks" ? "[[" + target + "]]" : "{{" + target + "}}";
			}
			function sources(wiki,target) {
				return wiki.filterTiddlers("[[" + (target || "Target") + "]" + operator + "[]sort[title]]");
			}
			function shadows(target) {
				return {ShadowSource: {text: text(target || "Target")}, Target: {text: ""}};
			}

			it("indexes shadow-to-shadow references on the first lookup", function() {
				var wiki = makeWiki();
				installPlugin(wiki,pluginTitle,shadows());
				expect(sources(wiki)).toEqual(["ShadowSource"]);
			});

			it("rebuilds a primed index when a plugin is registered, changed and removed", function() {
				var wiki = makeWiki();
				expect(sources(wiki)).toEqual([]);
				installPlugin(wiki,pluginTitle,shadows());
				expect(sources(wiki)).toEqual(["ShadowSource"]);
				installPlugin(wiki,pluginTitle,shadows("OtherTarget"));
				expect(sources(wiki)).toEqual([]);
				expect(sources(wiki,"OtherTarget")).toEqual(["ShadowSource"]);
				wiki.unregisterPluginTiddlers("plugin",[pluginTitle]);
				wiki.unpackPluginTiddlers();
				expect(sources(wiki,"OtherTarget")).toEqual([]);
			});

			it("replaces shadow references with a real override and restores them on deletion", function() {
				var wiki = makeWiki();
				installPlugin(wiki,pluginTitle,shadows());
				expect(sources(wiki)).toEqual(["ShadowSource"]);
				wiki.addTiddler({title: "ShadowSource", text: text("OtherTarget")});
				expect(sources(wiki)).toEqual([]);
				expect(sources(wiki,"OtherTarget")).toEqual(["ShadowSource"]);
				wiki.addTiddler({title: "ShadowSource", text: ""});
				expect(sources(wiki,"OtherTarget")).toEqual([]);
				wiki.deleteTiddler("ShadowSource");
				expect(sources(wiki)).toEqual(["ShadowSource"]);
			});

			it("uses a pre-existing override in the initial scan and after plugin changes", function() {
				var wiki = makeWiki();
				wiki.addTiddler({title: "ShadowSource", text: text("RealTarget")});
				installPlugin(wiki,pluginTitle,shadows());
				expect(sources(wiki)).toEqual([]);
				expect(sources(wiki,"RealTarget")).toEqual(["ShadowSource"]);
				installPlugin(wiki,pluginTitle,shadows("OtherTarget"));
				expect(sources(wiki,"OtherTarget")).toEqual([]);
				expect(sources(wiki,"RealTarget")).toEqual(["ShadowSource"]);
				wiki.unregisterPluginTiddlers("plugin",[pluginTitle]);
				wiki.unpackPluginTiddlers();
				expect(sources(wiki,"RealTarget")).toEqual(["ShadowSource"]);
				wiki.deleteTiddler("ShadowSource");
				expect(sources(wiki,"RealTarget")).toEqual([]);
			});

			it("follows plugin priority and restores the lower-priority shadow", function() {
				var wiki = makeWiki(), higherPlugin = pluginTitle + "-higher";
				installPlugin(wiki,pluginTitle,shadows());
				expect(sources(wiki)).toEqual(["ShadowSource"]);
				installPlugin(wiki,higherPlugin,shadows("OtherTarget"),"2");
				expect(sources(wiki)).toEqual([]);
				expect(sources(wiki,"OtherTarget")).toEqual(["ShadowSource"]);
				wiki.unregisterPluginTiddlers("plugin",[higherPlugin]);
				wiki.unpackPluginTiddlers();
				expect(sources(wiki)).toEqual(["ShadowSource"]);
				expect(sources(wiki,"OtherTarget")).toEqual([]);
			});

			it("excludes real and shadow system sources by default", function() {
				var wiki = makeWiki();
				wiki.addTiddler({title: "$:/RealSource", text: text("Target")});
				installPlugin(wiki,pluginTitle,{"$:/ShadowSource": {text: text("Target")}});
				expect(sources(wiki)).toEqual([]);
				wiki.addTiddler({title: "$:/LaterSource", text: text("Target")});
				expect(sources(wiki)).toEqual([]);
			});

			it("includes system sources on the initial scan only when configured yes", function() {
				var wiki = makeWiki();
				wiki.addTiddler({title: configTitle, text: "yes"});
				wiki.addTiddler({title: "$:/RealSource", text: text("Target")});
				installPlugin(wiki,pluginTitle,{"$:/ShadowSource": {text: text("Target")}});
				expect(sources(wiki)).toEqual(["$:/RealSource","$:/ShadowSource"]);
			});

			it("invalidates both primed indexes when the configuration changes or is deleted", function() {
				var wiki = makeWiki();
				wiki.addTiddler({title: "$:/RealSource", text: "[[Target]] {{Target}}"});
				installPlugin(wiki,pluginTitle,{"$:/ShadowSource": {text: "[[Target]] {{Target}}"}});
				expect(wiki.getTiddlerBacklinks("Target")).toEqual([]);
				expect(wiki.getTiddlerBacktranscludes("Target")).toEqual([]);
				wiki.addTiddler({title: configTitle, text: "yes"});
				expect(wiki.getTiddlerBacklinks("Target").sort()).toEqual(["$:/RealSource","$:/ShadowSource"]);
				expect(wiki.getTiddlerBacktranscludes("Target").sort()).toEqual(["$:/RealSource","$:/ShadowSource"]);
				wiki.addTiddler({title: configTitle, text: "no"});
				expect(sources(wiki)).toEqual([]);
				wiki.addTiddler({title: configTitle, text: "yes"});
				expect(sources(wiki)).toEqual(["$:/RealSource","$:/ShadowSource"]);
				wiki.deleteTiddler(configTitle);
				expect(sources(wiki)).toEqual([]);
			});

			it("updates enabled system sources and restores system shadows after overrides", function() {
				var wiki = makeWiki();
				wiki.addTiddler({title: configTitle, text: "yes"});
				installPlugin(wiki,pluginTitle,{"$:/ShadowSource": {text: text("Target")}});
				expect(sources(wiki)).toEqual(["$:/ShadowSource"]);
				wiki.addTiddler({title: "$:/ShadowSource", text: text("OtherTarget")});
				expect(sources(wiki)).toEqual([]);
				expect(sources(wiki,"OtherTarget")).toEqual(["$:/ShadowSource"]);
				wiki.deleteTiddler("$:/ShadowSource");
				expect(sources(wiki)).toEqual(["$:/ShadowSource"]);
				expect(sources(wiki,"OtherTarget")).toEqual([]);
				wiki.addTiddler({title: "$:/RealSource", text: text("Target")});
				expect(sources(wiki)).toEqual(["$:/RealSource","$:/ShadowSource"]);
				wiki.deleteTiddler("$:/RealSource");
				expect(sources(wiki)).toEqual(["$:/ShadowSource"]);
			});

			it("reads configuration from a shadow and restores it after deleting an override", function() {
				var wiki = makeWiki();
				installPlugin(wiki,pluginTitle,{
					"$:/config/BackIndexer/IncludeSystemTitles": {text: "yes"},
					"$:/ShadowSource": {text: text("Target")}
				});
				expect(sources(wiki)).toEqual(["$:/ShadowSource"]);
				wiki.addTiddler({title: configTitle, text: "no"});
				expect(sources(wiki)).toEqual([]);
				wiki.deleteTiddler(configTitle);
				expect(sources(wiki)).toEqual(["$:/ShadowSource"]);
			});

			it("keeps system targets visible regardless of the source policy", function() {
				var wiki = makeWiki();
				installPlugin(wiki,pluginTitle,{ShadowSource: {text: text("$:/Target")}});
				expect(sources(wiki,"$:/Target")).toEqual(["ShadowSource"]);
			});
		});
	});
});

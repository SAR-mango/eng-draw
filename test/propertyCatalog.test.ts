import assert from "node:assert/strict"
import { test } from "node:test"
import {
	activeTypes,
	colorName,
	compareDefinitions,
	contentIdFor,
	countText,
	countTypes,
	definitionFor,
	formatNumber,
	groupByValue,
	isExcludedId,
	typeSummary,
	groupKey,
	wireLabelsId,
	withGroups,
} from "../src/scripts/utils/propertyCatalog.ts"

test("text color of shapes, wire labels, and symbol labels is one property", () => {
	const shape = definitionFor("text:color", "Text", "Color")
	assert.equal(shape.name, "Text color")
	assert.equal(definitionFor("wire:label_color", "Label", "Color"), shape)
	assert.equal(definitionFor("label:color", "Label", "Color"), shape)
	assert.equal(shape.emptyName, "Default")
	assert.equal(definitionFor("fill:color", "Fill", "Color").emptyName, "No fill")
	assert.equal(definitionFor("stroke:width", "Stroke", "Width").name, "Stroke width")
	assert.notEqual(definitionFor("stroke:color", "Stroke", "Color").key, shape.key)
})

test("properties the catalog does not name are named by their section and caption", () => {
	assert.deepEqual(definitionFor("label:gap", "Label", "Gap"), {
		key: "label:gap",
		name: "Label: Gap",
		attribute: "caption:gap",
		groupName: "Gap",
	})
	assert.equal(definitionFor("voltage:bump", "<b>Voltage</b> label", "Bump").name, "Voltage label: Bump")
	assert.equal(definitionFor("manipulation:mirror", "", "Mirror").name, "Mirror")
	assert.equal(definitionFor("x:y", "", "").name, "x:y")
	// the same caption in two sections: one attribute, so one top item
	assert.equal(
		definitionFor("voltage:distance", "Voltage label", "Distance").attribute,
		definitionFor("current:distance", "Current label", "Distance").attribute
	)
})

test("text, labels, headers, and symbol options are left out", () => {
	for (const id of [
		"",
		"text:area",
		"wire:label",
		"label:label",
		"voltage:label",
		"current:label",
		"stroke:header",
		"info:name",
		"options:enum_Type",
	]) {
		assert.ok(isExcludedId(id), id)
	}
	for (const id of [
		"stroke:width",
		"text:color",
		"wire:vertical_label",
		"wire:label_color",
		"options:poles_start",
		"label:gap",
		"annotation:enabled",
		"options:optionfilled",
		"annotation:label",
		"annotation:value",
	]) {
		assert.ok(!isExcludedId(id), id)
	}
})

test("text and label settings count only while that text or label exists", () => {
	assert.equal(contentIdFor("text:color"), "text:area")
	assert.equal(contentIdFor("text:fontsize"), "text:area")
	assert.equal(contentIdFor("text:placeholder"), null)
	assert.equal(contentIdFor("label:color"), "label:label")
	assert.equal(contentIdFor("voltage:distance"), "voltage:label")
	assert.equal(contentIdFor("current:backwards"), "current:label")
	assert.equal(contentIdFor("wire:label_color"), wireLabelsId)
	assert.equal(contentIdFor("wire:vertical_label"), wireLabelsId)
	assert.equal(contentIdFor("stroke:color"), null)
	assert.equal(contentIdFor("arrows:first"), null)
})

test("the list follows the catalog, then the others by name", () => {
	const names = [
		definitionFor("label:gap", "Label", "Gap"),
		definitionFor("text:color", "Text", "Color"),
		definitionFor("current:distance", "Current label", "Distance"),
		definitionFor("fill:color", "Fill", "Color"),
		definitionFor("stroke:color", "Stroke", "Color"),
	]
		.sort(compareDefinitions)
		.map((definition) => definition.name)
	assert.deepEqual(names, ["Stroke color", "Fill color", "Text color", "Current label: Distance", "Label: Gap"])
})

test("values are named: preset colors, hex codes, empty colors, numbers", () => {
	assert.equal(colorName("#FFFFFF"), "White")
	assert.equal(colorName("#a44ee0"), "Purple")
	assert.equal(colorName("#123ABC"), "#123abc")
	assert.equal(colorName(null), "Default")
	assert.equal(colorName(null, "No fill"), "No fill")
	assert.equal(formatNumber(0.4), "0.4")
	assert.equal(formatNumber(1), "1")
	assert.equal(formatNumber(0.30000000000000004), "0.3")
	assert.equal(formatNumber(1.23456), "1.235")
	assert.equal(formatNumber(NaN), "—")
	assert.equal(countText(1, "component"), "1 component")
	assert.equal(countText(3, "component"), "3 components")
})

test("types are counted, most first, and summarized", () => {
	const counts = countTypes(["Wire", "Rectangle", "Wire", "Line", "Rectangle", "Wire"])
	assert.deepEqual(counts, [
		{ type: "Wire", count: 3 },
		{ type: "Rectangle", count: 2 },
		{ type: "Line", count: 1 },
	])
	assert.equal(typeSummary(counts), "Wire 3 · Rectangle 2 · Line 1")
	assert.deepEqual(countTypes([]), [])
})

test("a change applies to the checked types that are there, else to every type", () => {
	const available = ["Wire", "Rectangle", "Line"]
	assert.deepEqual([...activeTypes(new Set(), available)], available)
	assert.deepEqual([...activeTypes(new Set(["Wire"]), available)], ["Wire"])
	assert.deepEqual([...activeTypes(new Set(["Wire", "Ellipse"]), available)], ["Wire"])
	// checked types the property does not have: as if none were checked
	assert.deepEqual([...activeTypes(new Set(["Ellipse"]), available)], available)
})

test("entries are grouped by equal value in the order each value first occurs", () => {
	const groups = groupByValue([1, 2, 1, 3, 2, 1], (a, b) => a == b)
	assert.deepEqual(groups, [[1, 1, 1], [2, 2], [3]])
	assert.deepEqual(
		groupByValue([], () => true),
		[]
	)
})

test("attributes shared by several entries: color, opacity, arrowheads, poles", () => {
	const attribute = (id: string) => definitionFor(id, "", "").attribute
	assert.equal(attribute("stroke:color"), attribute("fill:color"))
	assert.equal(attribute("text:color"), attribute("stroke:color"))
	assert.equal(definitionFor("text:color", "", "").groupName, "Color")
	assert.equal(attribute("stroke:opacity"), attribute("fill:opacity"))
	assert.equal(definitionFor("fill:opacity", "", "").groupName, "Opacity")
	assert.equal(attribute("arrows:first"), attribute("arrows:second"))
	assert.equal(attribute("options:poles_start"), attribute("options:poles_end"))
	assert.equal(attribute("stroke:width"), undefined)
	assert.equal(groupKey("color"), "group:color")
})

test("a top item goes where its first entry would be, with its entries under it", () => {
	const items = [
		"Stroke color",
		"Stroke width",
		"Stroke opacity",
		"Fill color",
		"Fill opacity",
		"Text color",
		"Font size",
	]
	const key = (item: string) =>
		item.endsWith("color") ? "color"
		: item.endsWith("opacity") ? "opacity"
		: null
	const list = withGroups(items, key, (members) => "All: " + members.join(" + "))
	assert.deepEqual(list, [
		{ item: "All: Stroke color + Fill color + Text color", sub: false },
		{ item: "Stroke color", sub: true },
		{ item: "Fill color", sub: true },
		{ item: "Text color", sub: true },
		{ item: "Stroke width", sub: false },
		{ item: "All: Stroke opacity + Fill opacity", sub: false },
		{ item: "Stroke opacity", sub: true },
		{ item: "Fill opacity", sub: true },
		{ item: "Font size", sub: false },
	])
	// one entry of an attribute: no top item
	assert.deepEqual(
		withGroups(["Stroke color", "Stroke width"], key, () => "x"),
		[
			{ item: "Stroke color", sub: false },
			{ item: "Stroke width", sub: false },
		]
	)
	assert.deepEqual(
		withGroups([], key, () => "x"),
		[]
	)
})

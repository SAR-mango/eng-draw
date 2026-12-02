import assert from "node:assert/strict"
import { test } from "node:test"
import { oneStepBackward, oneStepForward, toBack, toFront } from "../src/scripts/utils/drawOrder.ts"

/** Items "A" to "E", back to front, and the chosen ones from a string such as "BD". */
const items = ["A", "B", "C", "D", "E"]
const chosen = (names: string) => new Set(names.split(""))
const order = (list: string[]) => list.join("")

test("Foreground puts the chosen items on top, each group in its own order", () => {
	assert.equal(order(toFront(items, chosen("C"))), "ABDEC")
	assert.equal(order(toFront(items, chosen("BD"))), "ACEBD")
	assert.equal(order(toFront(items, chosen("ACE"))), "BDACE")
	assert.equal(order(toFront(items, chosen("ABCE"))), "DABCE")
	assert.equal(order(toFront(items, chosen("DE"))), "ABCDE")
	assert.equal(order(toFront(items, chosen("ABCDE"))), "ABCDE")
})

test("Background puts the chosen items at the back, each group in its own order", () => {
	assert.equal(order(toBack(items, chosen("C"))), "CABDE")
	assert.equal(order(toBack(items, chosen("BD"))), "BDACE")
	assert.equal(order(toBack(items, chosen("ACE"))), "ACEBD")
	assert.equal(order(toBack(items, chosen("AB"))), "ABCDE")
})

test("Forward moves each chosen item one step up, past the item in front of it", () => {
	assert.equal(order(oneStepForward(items, chosen("C"))), "ABDCE")
	assert.equal(order(oneStepForward(items, chosen("BD"))), "ACBED")
	// a block of chosen items moves up together
	assert.equal(order(oneStepForward(items, chosen("CD"))), "ABECD")
	// at the front: stays; a chosen item behind it moves up to it
	assert.equal(order(oneStepForward(items, chosen("BE"))), "ACBDE")
	assert.equal(order(oneStepForward(items, chosen("DE"))), "ABCDE")
	assert.equal(order(oneStepForward(items, chosen("ABCE"))), "DABCE")
})

test("Backward moves each chosen item one step down, past the item behind it", () => {
	assert.equal(order(oneStepBackward(items, chosen("C"))), "ACBDE")
	assert.equal(order(oneStepBackward(items, chosen("BD"))), "BADCE")
	assert.equal(order(oneStepBackward(items, chosen("BC"))), "BCADE")
	assert.equal(order(oneStepBackward(items, chosen("AD"))), "ABDCE")
	assert.equal(order(oneStepBackward(items, chosen("AB"))), "ABCDE")
	assert.equal(order(oneStepBackward(items, chosen("ABCE"))), "ABCED")
})

test("every order keeps each item exactly once and leaves the input list as it was", () => {
	const input = items.slice()
	for (const reorder of [toFront, toBack, oneStepForward, oneStepBackward]) {
		for (const names of ["", "A", "E", "BD", "ACE", "ABCDE"]) {
			const next = reorder(input, chosen(names))
			assert.deepEqual(next.slice().sort(), items)
		}
	}
	assert.deepEqual(input, items)
})

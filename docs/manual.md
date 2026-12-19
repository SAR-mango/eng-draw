---
title: eng-draw Manual
---

<style>
	body { max-width: 1050px; margin: 2rem auto; padding: 0 1.25rem; color: #222; font: 16px/1.65 system-ui, sans-serif; }
	h1, h2, h3 { line-height: 1.2; margin-top: 2rem; }
	img { display: block; width: 100%; height: auto; margin: 1.25rem 0; border: 1px solid #ddd; }
	table { border-collapse: collapse; width: 100%; }
	th, td { border: 1px solid #ddd; padding: .45rem .65rem; text-align: left; vertical-align: top; }
	code { background: #f5f5f5; padding: .1rem .25rem; }
</style>

# eng-draw Manual

eng-draw is a drawing editor for electrical circuits and engineering block diagrams. It draws with SVG, so lines and labels stay sharp when you zoom, export, or place a drawing in a report. A saved eng-draw SVG is both a picture and an editable drawing file.

Use the toolbar to place symbols and drawing objects, then use the grid, snapping, labels, and property pane to refine the result. This manual walks through a small circuit and a standard closed-loop control-system diagram before describing the rest of the editor.

## Table of contents

- [Quick start](#quick-start)
- [The workspace](#the-workspace)
- [Example 1: draw a simple circuit](#example-1-draw-a-simple-circuit)
- [Example 2: draw a control-system block diagram](#example-2-draw-a-control-system-block-diagram)
- [Drawing tools](#drawing-tools)
- [Components and symbol menu](#components-and-symbol-menu)
- [Selecting and editing](#selecting-and-editing)
- [Labels, values, and math](#labels-values-and-math)
- [Connections and junctions](#connections-and-junctions)
- [Save, load, and export](#save-load-and-export)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Notes and troubleshooting](#notes-and-troubleshooting)

## Quick start

1. Open the component menu (the transistor-shaped toolbar button, or press <kbd>A</kbd>) and choose a category and symbol.
2. Press <kbd>R</kbd> to rotate the preview if needed, then click once to place the component. For a transmission line, click the two endpoints.
3. Choose a wire, line, arrow, or shape tool and click its points. Press <kbd>Enter</kbd> to finish a multi-point path, or click its last point again.
4. Press <kbd>Esc</kbd> when you are done placing that kind of object. The current placement preview is canceled and the editor returns to selection mode.
5. Save with <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>S</kbd>. The downloaded SVG can be loaded back into eng-draw and keeps its editable drawing data.

Objects snap to the grid by default. Hold <kbd>Shift</kbd> while drawing or dragging to temporarily turn snapping off.

## The workspace

The toolbar runs across the top. It contains the component menu, wire, arrow, straight-line, arc/freehand, rectangle/text, ellipse, summing junction, connected terminal, undo/redo, the property editor, file actions, tab management, and Help. On a narrow window, some file actions move into the menu at the upper right.

The canvas is the large white drawing area. Its fine grid marks snap locations, heavier grid lines mark centimetres, and the darker axes mark the origin. New drawings open at a useful working zoom. In the property pane, **Reset view** restores that opening frame and **Fit view** frames all drawing objects. Use two-finger trackpad scrolling to pan, pinch to zoom, or hold <kbd>Ctrl</kbd>/<kbd>⌘</kbd> while scrolling to zoom with a mouse. You can also pan with right-drag, Shift-drag, or double-click-and-drag on empty canvas.

Open the sliders icon to the right of Redo for the property pane. With nothing selected it shows drawing settings: view controls, grid subdivision, circuit annotation, and Auto junction dots. With a selection it lists editable properties. Click the icon again or **Close** to leave the property editor.

Choose 4, 8, or 10 subdivisions per centimetre in **Grid cell subdivisions**. More subdivisions allow finer placement; changing this setting does not move existing objects. Default drawing ink is black, and drawing text uses Computer Modern unless you change its font property.

Each browser tab has its own drawing and view. Use the tab icon near the right end of the toolbar to create or manage tabs. Drawings and views are restored after a reload; the undo/redo stack is kept only while that tab remains open.

## Example 1: draw a simple circuit

Draw a loop with a voltage source, a 1 kΩ resistor, and a ground connection. Place the parts first, then use wires to close the loop.

![A voltage source, resistor, ground, and return wire drawn in eng-draw.](images/simple-circuit.png)

1. **Place the source.** Open the component menu and choose **Sources, wiring, and switches** → **Voltage source**. Click near the left side of the canvas. The positive terminal points up. Press <kbd>Esc</kbd> to stop placing sources.
2. **Place the resistor.** Choose **Passive** → **Resistor**. Press <kbd>R</kbd> to turn it horizontal. Click above and to the right of the source, then press <kbd>Esc</kbd>. Leave room for the wires on both sides.
3. **Add ground.** Choose **Sources, wiring, and switches** → **Signal ground** and click the lower source terminal. Press <kbd>Esc</kbd>. A ground’s anchor is at its open connection end.
4. **Connect the positive side.** Press <kbd>W</kbd> and click the source’s upper pin. Click directly above it at the height of the resistor, then click the resistor’s left pin. Press <kbd>Enter</kbd> to finish the wire.
5. **Draw the return path.** Start at the resistor’s right pin. Click farther right on the same row, then directly below that point at the height of the ground connection. Click the grounded source pin and press <kbd>Enter</kbd>, then <kbd>Esc</kbd>.
6. **Show references.** Click empty space and open **General settings**. Click **Run annotation**, choose **By row**, then click **Apply**. The resistor becomes R1 and the source becomes V1. Select the resistor and enter <code>1k</code> in **Value**.
7. **Save an editable copy.** Press <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>S</kbd>, choose a filename, and save the `.svg`. Loading that SVG restores the drawing objects and their properties.

To add a switch, leave a gap in the return wire and place an **SPST** in it. Connect both pins and change **State** to open or close the switch. For an **SPDT**, flip it vertically to change throws.

## Example 2: draw a control-system block diagram

This example uses ordinary rectangles for the controller, plant, and feedback transfer function, plus arrows and a summing junction. The feedback path returns the measured output through `H(s)` to the negative input of the summing junction.

![A closed-loop control-system block diagram with reference, controller, plant, output, feedback H(s), and a summing junction.](images/control-system.png)

1. **Place the summing junction.** Click the circular-plus **Junction** tool and place it at the left of the forward path. Its default type is Sum. In its properties, use **Signs** to mark the positive and negative input corners. This dedicated junction is a diagram symbol; it is different from an Auto junction dot used to show an electrical wire branch.
2. **Draw the blocks.** Choose the rectangle tool and click two opposite corners to make a controller block. Double-click inside it, enter `C(s)` in the text field in the property pane, and press <kbd>Enter</kbd>. Repeat for the plant (`G(s)`) and feedback block (`H(s)`). Use an ellipse instead if you want a different shape.
3. **Label the signals.** Double-click the input arrow and enter `r(t)`; label the output arrow `y(t)`. The same inline editor accepts ordinary text or math such as `$r(t)$` and `\(G(s)\)`. Use a text box when a label should sit away from a line.
4. **Draw the forward arrows.** Select the straight-arrow tool (or press <kbd>Shift</kbd>+<kbd>A</kbd>). For each arrow, click its tail and tip, then press <kbd>Enter</kbd> to finish that arrow. Connect the reference to the summing junction, then the summing junction to the controller, the controller to the plant, and the plant to the output. Press <kbd>Esc</kbd> when you finish placing arrows.
5. **Route the feedback path.** Use the straight-line tool to draw a vertical segment down from the output and a horizontal segment to the right side of `H(s)`. Place a connected terminal at the split in the output line. Use straight arrows to show the return direction: one enters `H(s)` from the right, one points left from `H(s)` toward the summing junction, and one points up into the negative input.
6. **Align and tidy.** Drag objects into line, or select multiple blocks and use the alignment and distribution controls in the right pane. Use the property editor to set consistent stroke widths, colors, or arrowheads across several selected objects.
7. **Fit and export.** Click **Fit view** to frame the diagram. Save an editable SVG, or use **Export PNG** for a raster image. The exported SVG remains vector artwork.

For a curved connection, use the dropdown beside Line to choose **Arc** or **Freehand**. Drag an arc between its endpoints, then drag its middle handle to adjust the bend. Freehand follows the pointer and snaps its endpoints on release. Select a curve to set Start or End arrowheads.

## Drawing tools

| Tool               | How to use it                                                                                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Component menu     | Pick a symbol and category. The chosen symbol remains active for repeated placement until you press <kbd>Esc</kbd> or right-click.                                                                                          |
| Wire               | Click each corner to route a connected path. Press <kbd>Enter</kbd> or click the last point again to finish. Hold <kbd>Ctrl</kbd>/<kbd>⌘</kbd> while drawing to constrain segments to straight horizontal or vertical runs. |
| Straight arrow     | Click tail and tip, then press <kbd>Enter</kbd> to finish. Use the property pane to set Start or End arrowheads on wires, straight lines, and curves.                                                                       |
| Straight line      | Click its two endpoints, then press <kbd>Enter</kbd> to finish. A line is not electrically connected like a wire.                                                                                                           |
| Arc / Freehand     | Choose the mode from the dropdown beside Line. Arcs have a draggable bend handle; Freehand smooths the trace and snaps the ends on release. Both support arrowheads.                                                        |
| Rectangle / text   | Click two opposite corners. Double-click inside to edit text. An empty rectangle is a block or frame; a rectangle with text can be an annotation.                                                                           |
| Ellipse            | Click two opposite corners. Double-click inside to edit text.                                                                                                                                                               |
| Junction           | Places a summing or multiplying circle. Its Type and corner Signs are editable.                                                                                                                                             |
| Connected terminal | Places an open-circle electrical terminal. Press <kbd>.</kbd> to activate this tool.                                                                                                                                        |
| Undo / Redo        | Reverse or restore the last edit. Undo history does not survive closing or reloading a tab.                                                                                                                                 |
| Property editor    | List and change drawing-wide or selected-object properties. Use type filters to narrow large selections.                                                                                                                    |

The editor uses an explicit branch to connect a wire junction. A plain crossing stays unconnected. **Auto junction dots** starts off each time you open or reload the editor. Turning it on marks existing branches and adds dots to new ones. Generated dots disappear when their branches are removed.

## Components and symbol menu

The transistor-shaped toolbar icon opens the component picker. It contains these families:

| Category                      | Typical contents                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Passive                       | Resistor, capacitor, inductor, and potentiometer. Passives expose properties such as Value, Variable, and Label.                                                                                                                                                                                                                                                                                                                                                   |
| Active                        | NPN, PNP, NMOS, PMOS, diode, buffer, and operational amplifier. A diode’s Type selects silicon, Zener, or Schottky artwork.                                                                                                                                                                                                                                                                                                                                        |
| Sources, wiring, and switches | Voltage and current sources, controlled voltage and current sources, sinusoidal voltage source, battery, signal and earth grounds, VCC/VDD and bar supply, ammeter, voltmeter, unconnected terminal, current arrow, jump-over junction, SPST, and SPDT. SPST has a State control. Flip SPDT vertically to change throws. The current arrow starts up or right; press <kbd>R</kbd> while placing it to reverse direction.                                                                                  |
| Digital                       | AND, OR, NAND, NOR, XOR, XNOR, buffer, NOT, flip-flop, latch, and inversion bubble. Gates have 2–8 input pins and can show a Schmitt mark. Choose **Inversion bubble** and click a gate pin to add or remove a manual bubble; on empty canvas, the tool places a standalone bubble. Hover a manual bubble to reveal its delete mark. Built-in gate bubbles are part of the symbol. Flip-flops and latches can be SR, JK, or D; latches can show PRE and RST edges. |
| RF                            | Antenna, impedance, transmission line, and stub. Antennas can show transmit or receive waves.                                                                                                                                                                                                                                                                                                                                                                      |

Passives, diodes, voltage and current sources, batteries, meters, SPST switches, and impedances have fixed pins. Fixed leads stop at the first point outside the body on the standard four-subdivision grid. Connect wires directly to the ends of resistors, inductors, potentiometer tracks and impedances, or to the input end of a stub. The menu icons show extra leads to mark the connections. Use **Wire** to extend a connection. Existing drawings keep their saved endpoints.

On NMOS and PMOS, connect the gate at the middle of the gate bar. The two horizontal branches end at the source and drain connection points. The menu shows short leads to mark these connections.

All four parts in **Passive** and **Impedance** in **RF** start vertically. The potentiometer wiper points left. Press <kbd>R</kbd> to rotate the preview counterclockwise or <kbd>Shift</kbd>+<kbd>R</kbd> to rotate clockwise. The next copy keeps the orientation you chose.

Transistor symbols are grouped so they move and select together. Ungroup a transistor when you need to edit its individual wires.

## Selecting and editing

- Click an object to select it. Drag on empty canvas to make a selection box. Hold <kbd>Ctrl</kbd>/<kbd>⌘</kbd> and click to add or remove an object from the selection.
- Hold <kbd>Shift</kbd> while clicking to keep the current selection. Hold <kbd>Ctrl</kbd>/<kbd>⌘</kbd> while dragging a selection box to toggle the objects it touches.
- Drag a selected object to move it. Hold <kbd>Ctrl</kbd>/<kbd>⌘</kbd> while dragging a component to move other components whose connection nodes touch it.
- Select one object and drag its handles to resize or reshape it. Wires can be rerouted by dragging bends or endpoints.
- Press <kbd>R</kbd> to rotate the selected or hovered object 90° counterclockwise; <kbd>Shift</kbd>+<kbd>R</kbd> rotates clockwise. <kbd>Shift</kbd>+<kbd>X</kbd> flips top-to-bottom and <kbd>Shift</kbd>+<kbd>Y</kbd> flips left-to-right. Rotation and flips also work while placing a component.
- Press <kbd>M</kbd> to move the selection or hovered object. Click to place it; <kbd>Esc</kbd> restores it to its original position.
- Press <kbd>C</kbd> to copy the selection or hovered object into repeat-paste mode. <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>C</kbd> copies, and <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>X</kbd> cuts. Paste remains active so each click places another copy; press <kbd>Esc</kbd> or right-click to stop.
- Press <kbd>Delete</kbd>, <kbd>Backspace</kbd>, or <kbd>X</kbd> to delete a selection. With no selection, <kbd>X</kbd> deletes the object under the pointer. <kbd>Delete</kbd> opens the eraser when nothing is selected; <kbd>Backspace</kbd> requires a selection.
- Double-click a component to focus its Label field in the property pane. Double-click a rectangle or ellipse to edit its text. Double-click a wire, line, or arrow segment to edit a segment label.
- Select several objects to align or distribute them. Click one selected object to set the alignment reference, then use the controls in the right pane.
- Use the ordering controls to bring an object forward or send it behind overlapping objects.

The property editor can show properties for the drawing or the selection, including members inside groups. A property edit applies to every listed object that has that property. Color, opacity, and arrowhead controls can apply to all relevant parts. Component-type filters limit which objects appear in the list.

## Labels, values, and math

Click empty space to open **General settings**. Once the drawing has a part that can be numbered, click **Run annotation**. Choose **By row** (left to right, then down) or **By column** (top to bottom, then right). Click **Apply** to number the drawing.

Numbering runs only when you ask. Moving or deleting parts leaves other numbers alone. New parts and pasted copies of existing references wait for the next run. Copies keep their custom labels and values.

- **Keep existing annotations** fills gaps. If you have R1 and R3, the next unnumbered resistor becomes R2.
- **Reset existing annotations** renumbers parts in the chosen order. Values and label placement are preserved.
- **Replace custom labels with numbers** is a separate choice, off by default. Changing R1 to R12 still gives the resistor a numbered reference. Changing it to RL makes it a custom label. Check this box to include RL in numbering again, or edit it back to a reference such as R1.

**Clear annotations** removes numbered references (**Annotations**), **Custom labels**, or both from parts eligible for numbering. Values stay in place. Undo restores the cleared text in one step. Drag a label or value to reposition it. Both move with the part and snap at twice the drawing grid density.

Common electrical prefixes and units are formatted in values: for example, a resistor value of `10k` or capacitor value of `4.7uF`. You can edit labels at any time. The usual prefixes are R, L, C, Z, V, and I for quantities; Q, U, D, S, and B are upright part references. Digital parts use U. RF references include A, TL, and ST.

For a wire, straight line, or arrow, double-click a segment to place an 8 pt label. Double-click an endpoint or bend to label that point; point labels are upright and sit 2 pt from the point. A junction dot on a wire forwards the double-click to the wire. Segment labels may follow the line or remain upright. Type inline math as `$V_{in}$` or `\(V_{in}\)`; the preview updates as you type. Press <kbd>Enter</kbd> to commit, <kbd>Shift</kbd>+<kbd>Enter</kbd> for a new line, or <kbd>Esc</kbd> to cancel.

Drawing shapes support text alignment, wrapping, font choice, and 4–72 pt font sizes. The default is Computer Modern; Times, Helvetica, and Courier are also available. Drawing font text is exported as vector paths so it remains sharp and does not depend on the viewer having the font installed. Text you type in a symbol property such as a component Label is distinct from text placed inside a shape.

## Connections and junctions

Electrical wires and straight lines are separate tools: a wire represents an electrical path, while a straight line is ordinary artwork. Clicking the same endpoint twice or pressing <kbd>Enter</kbd> finishes a path. Use <kbd>Ctrl</kbd>/<kbd>⌘</kbd> during wire drawing for straight routed segments. Terminals are shown while placing a symbol; snapped terminals highlight so you can see which connection points will meet the grid.

Turn on **Auto junction dots** to mark existing wire branches in one undo step. The editor skips plain crossings, transistor internals and placement previews. When you turn it off and the drawing contains junction dots, choose **Keep dots** or **Erase all**. Esc keeps the dots. Erasing removes every junction dot in the drawing, including dots placed by hand or inside groups. The wires stay in place. One Undo restores the dots and leaves the switch off.

The filled **Connected terminal** tool in the toolbar places a dot on a connection point. The circular-plus **Junction** tool is a summing-junction symbol for block diagrams; it can also be set to multiplication and has editable corner signs. The **Unconnected terminal** symbol in the component menu uses an open circle to mark a free connection point. A jump-over junction marks a wire crossing that should remain unconnected.

## Save, load, and export

| Action                                                                       | Result                                                                                                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Save (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>S</kbd>)                             | Downloads an `.svg` picture that eng-draw can load again. The `<metadata>` element carries the editable eng-draw drawing.                               |
| Load (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>O</kbd>)                             | Replaces the active tab’s drawing with an eng-draw SVG, or a legacy `.json` component drawing.                                                          |
| Export SVG code (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd>) | Opens the rendered SVG source. Copy places it on the clipboard; Save writes an SVG file.                                                                |
| Export PNG (<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>)      | Exports at 1200 dpi using the colors on screen. The background is transparent unless **Background** is checked. Copy places the image on the clipboard. |

SVG is best for further editing and vector documents. PNG is useful for applications that need a raster image. Saving and exporting copy the current drawing; they do not publish or upload it anywhere. Reloading the browser restores the active tab from local browser storage, but it clears undo/redo history, so save SVG files for dependable backups.

## Keyboard shortcuts

| Shortcut                                                                                   | Action                                                                                              |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| <kbd>A</kbd> or <kbd>Q</kbd>                                                               | Open the component menu                                                                             |
| <kbd>W</kbd>                                                                               | Activate wire placement                                                                             |
| <kbd>Shift</kbd>+<kbd>A</kbd>                                                              | Activate straight-arrow placement                                                                   |
| <kbd>T</kbd>                                                                               | Place a rectangle/text box                                                                          |
| <kbd>.</kbd>                                                                               | Place a connected terminal                                                                          |
| <kbd>M</kbd>                                                                               | Move the selection or hovered object                                                                |
| <kbd>C</kbd>                                                                               | Copy the selection or hovered object and start repeat-paste                                         |
| <kbd>R</kbd> / <kbd>Shift</kbd>+<kbd>R</kbd>                                               | Rotate counterclockwise / clockwise by 90°                                                          |
| <kbd>Shift</kbd>+<kbd>X</kbd> / <kbd>Shift</kbd>+<kbd>Y</kbd>                              | Flip vertically / horizontally                                                                      |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>A</kbd>                                                  | Select all                                                                                          |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>C</kbd>, <kbd>V</kbd>, <kbd>X</kbd>                      | Copy, paste, cut                                                                                    |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Z</kbd>                                                  | Undo                                                                                                |
| <kbd>Ctrl</kbd>+<kbd>Y</kbd> or <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> | Redo                                                                                                |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>S</kbd>, <kbd>O</kbd>                                    | Save SVG, load drawing                                                                              |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd>, <kbd>P</kbd>                   | Export SVG code, export PNG                                                                         |
| <kbd>Esc</kbd> or right-click                                                              | Stop placement, paste, or move mode and return to selection                                         |
| <kbd>Delete</kbd>, <kbd>Backspace</kbd>, or <kbd>X</kbd>                                   | Delete the selection; without a selection, X deletes the hovered object and Delete opens the eraser |

Here <kbd>Ctrl</kbd> is used on Windows/Linux and <kbd>⌘</kbd> is used on macOS. Browser and operating-system shortcuts can take precedence while a text field is focused.

## Notes and troubleshooting

- If a wire is not connected, zoom in and check that its endpoint is on the component’s highlighted snap point. Hold Shift only when you intentionally need a non-grid location.
- If crossing wires should connect, draw an explicit branch and enable Auto junction dots. A plain crossing stays separate.
- If the right pane shows component properties when you want drawing settings, click empty canvas or deselect the objects first.
- If a label is hidden, select the part and check its Label, Value, visibility, or annotation settings.
- If a drawing is hard to find after a reload, use the tab manager. Each open tab has its own drawing; use Save to make an SVG backup outside the browser.
- If a downloaded SVG must be edited later, use Save or Export SVG. PNG is a picture and does not retain editable eng-draw objects.
- The static GitHub Pages version does not run the optional Python sharing server. File-based SVG save/load and image export work in the browser.
- Some interface icons use Google Material Symbols and need an internet connection to display. The drawing, MathJax, symbol library, and drawing fonts are bundled with the site.
- The editor draws diagrams; it does not solve or simulate circuits or control systems.

For source code, project notes, and issue reporting, visit the [eng-draw GitHub repository](https://github.com/SAR-mango/eng-draw).

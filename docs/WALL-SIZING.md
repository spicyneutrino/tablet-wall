# Choose how the wall gets its size

Use **Fixed bounds** when you already know the size of the canvas. Use
**Fit to tablets** when the screens you have placed define its size.

```mermaid
flowchart TD
    Start{"What sets the canvas size?"}
    Start -->|"A known width and height"| Fixed["Fixed bounds"]
    Start -->|"The placed tablets"| Fit["Fit to tablets"]
    Fixed --> FixedEdit["Moving a tablet keeps the canvas size"]
    Fit --> FitEdit["Moving a tablet can resize the canvas"]
    FixedEdit --> Apply["Apply layout"]
    FitEdit --> Apply
```

## Set wall bounds

In the [wall workspace](http://127.0.0.1:8000/controller/app/), switch Preview
to **Tablets**. Open **Layout tools → Wall bounds** and choose a **Wall sizing**
mode. With fixed bounds, enter the width and height. A measured wall also has
an X and Y origin, and uses millimetres. A logical wall starts at zero and
uses logical units.

With **Fit to tablets**, the wall encloses the placed tablet bodies. Use
**Outer padding** to add room around them. Offline tablets and reserved spots
keep their footprints. Unplaced tablets contribute no footprint. If no tablets
are placed, the wall keeps its previous dimensions until a tablet is added.
Switching back to fixed bounds keeps the fitted dimensions as a starting point.

Select **Done** to return to Preview, then **Apply layout** to commit the draft.

## Arrange tablets in rows

To build a new grid, switch Preview to **Tablets** and choose **New grid…**.
Under **Tablet sizing**, choose **Use screen shapes** for logical units or
**Use measured sizes (mm)** for a physical wall. Set the row and column count,
gap, padding, and tablet order. Select **Preview grid** to inspect the proposal
before applying it.

To move tablets already on the wall into rows, switch Preview to **Tablets**
and select **Layout tools → Pack**. Packing preserves screen sizes and
orientations. Each row starts below the tallest body in the preceding row.
A zero gap places cardinally mounted bodies edge to edge where their sizes
allow it. At other angles, packing uses the body's enclosing rectangle.

## Match the physical installation

Logical dimensions describe relative screen positions. Use a measured layout
when you need positions in millimetres. Measure or confirm the actual panels
and bezels, calibrate each tablet, and set its mount angle. Each measured
placement pins a specific profile and calibration revision. Fitting needs the
profile pinned by the placement, even if a newer measurement exists.
[Physical calibration](PHYSICAL-CALIBRATION.md)

Fitting changes the canvas the image uses. Irregular layouts can leave holes
and corners with no tablet. For images using Fill or Fit, changing the shape
of the canvas can change the crop. An explicit image position uses the
coordinates of its saved layout kind. Preview the image again after changing
the arrangement.

## Compatibility editor

`/controller/experimental.html` keeps the old logical wall tools. Changing
fixed bounds leaves tablet positions in place. In tablet-fit mode, the editor
can translate the arrangement to bring its top-left corner to the requested
margin. The wall workspace keeps the origin of a measured arrangement, which
can be negative.

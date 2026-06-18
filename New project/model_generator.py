from pathlib import Path

from PIL import Image, ImageFilter, ImageOps, UnidentifiedImageError


class ModelGenerationError(Exception):
    pass


def _resampling_filter():
    if hasattr(Image, "Resampling"):
        return Image.Resampling.LANCZOS
    return Image.LANCZOS


def _target_size(width, height, detail):
    if width <= 0 or height <= 0:
        raise ModelGenerationError("The image has no readable size.")

    if width >= height:
        columns = detail
        rows = max(2, round(detail * (height / width)))
    else:
        rows = detail
        columns = max(2, round(detail * (width / height)))

    return columns, rows


def _vertex_index(columns, row, column):
    return row * columns + column + 1


def _bottom_vertex_index(columns, rows, row, column):
    return columns * rows + _vertex_index(columns, row, column)


def generate_relief_obj(
    image_file,
    output_path=None,
    detail=96,
    depth=0.55,
    smoothing=1,
    base_thickness=0.08,
    invert=False,
):
    try:
        with Image.open(image_file) as image:
            image = ImageOps.exif_transpose(image)
            original_width, original_height = image.size
            grayscale = ImageOps.grayscale(image)
    except UnidentifiedImageError as exc:
        raise ModelGenerationError("That file does not look like a valid image.") from exc
    except OSError as exc:
        raise ModelGenerationError("The image could not be opened.") from exc

    detail = max(32, min(180, int(detail)))
    depth = max(0.05, min(2.0, float(depth)))
    smoothing = max(0, min(6, int(smoothing)))
    base_thickness = max(0.0, min(0.5, float(base_thickness)))

    columns, rows = _target_size(original_width, original_height, detail)
    grayscale = grayscale.resize((columns, rows), _resampling_filter())

    if smoothing:
        grayscale = grayscale.filter(ImageFilter.GaussianBlur(radius=smoothing * 0.45))

    pixels = list(grayscale.getdata())
    image_aspect = original_width / original_height

    if image_aspect >= 1:
        model_width = 2.0
        model_depth = 2.0 / image_aspect
    else:
        model_width = 2.0 * image_aspect
        model_depth = 2.0

    x_step = model_width / (columns - 1)
    z_step = model_depth / (rows - 1)
    bottom_y = -base_thickness

    lines = [
        "# Generated from a 2D image by the Image to 3D Model starter app",
        "o image_relief",
    ]

    heights = []
    for row in range(rows):
        for column in range(columns):
            shade = pixels[row * columns + column] / 255.0
            if invert:
                shade = 1.0 - shade

            y = shade * depth
            x = (column * x_step) - (model_width / 2)
            z = (model_depth / 2) - (row * z_step)
            heights.append(y)
            lines.append(f"v {x:.6f} {y:.6f} {z:.6f}")

    for row in range(rows):
        for column in range(columns):
            x = (column * x_step) - (model_width / 2)
            z = (model_depth / 2) - (row * z_step)
            lines.append(f"v {x:.6f} {bottom_y:.6f} {z:.6f}")

    face_count = 0
    lines.append("s 1")

    for row in range(rows - 1):
        for column in range(columns - 1):
            a = _vertex_index(columns, row, column)
            b = _vertex_index(columns, row, column + 1)
            c = _vertex_index(columns, row + 1, column + 1)
            d = _vertex_index(columns, row + 1, column)
            lines.append(f"f {a} {b} {c} {d}")
            face_count += 1

    lines.append("s off")

    for row in range(rows - 1):
        for column in range(columns - 1):
            a = _bottom_vertex_index(columns, rows, row, column)
            b = _bottom_vertex_index(columns, rows, row + 1, column)
            c = _bottom_vertex_index(columns, rows, row + 1, column + 1)
            d = _bottom_vertex_index(columns, rows, row, column + 1)
            lines.append(f"f {a} {b} {c} {d}")
            face_count += 1

    for column in range(columns - 1):
        top_a = _vertex_index(columns, 0, column)
        top_b = _vertex_index(columns, 0, column + 1)
        bottom_b = _bottom_vertex_index(columns, rows, 0, column + 1)
        bottom_a = _bottom_vertex_index(columns, rows, 0, column)
        lines.append(f"f {top_a} {top_b} {bottom_b} {bottom_a}")
        face_count += 1

        top_a = _vertex_index(columns, rows - 1, column + 1)
        top_b = _vertex_index(columns, rows - 1, column)
        bottom_b = _bottom_vertex_index(columns, rows, rows - 1, column)
        bottom_a = _bottom_vertex_index(columns, rows, rows - 1, column + 1)
        lines.append(f"f {top_a} {top_b} {bottom_b} {bottom_a}")
        face_count += 1

    for row in range(rows - 1):
        top_a = _vertex_index(columns, row + 1, 0)
        top_b = _vertex_index(columns, row, 0)
        bottom_b = _bottom_vertex_index(columns, rows, row, 0)
        bottom_a = _bottom_vertex_index(columns, rows, row + 1, 0)
        lines.append(f"f {top_a} {top_b} {bottom_b} {bottom_a}")
        face_count += 1

        top_a = _vertex_index(columns, row, columns - 1)
        top_b = _vertex_index(columns, row + 1, columns - 1)
        bottom_b = _bottom_vertex_index(columns, rows, row + 1, columns - 1)
        bottom_a = _bottom_vertex_index(columns, rows, row, columns - 1)
        lines.append(f"f {top_a} {top_b} {bottom_b} {bottom_a}")
        face_count += 1

    obj_text = "\n".join(lines) + "\n"

    if output_path:
        Path(output_path).write_text(obj_text, encoding="utf-8")

    stats = {
        "columns": columns,
        "rows": rows,
        "vertices": columns * rows * 2,
        "faces": face_count,
        "minHeight": round(min(heights), 4),
        "maxHeight": round(max(heights), 4),
    }

    return obj_text, stats

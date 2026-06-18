from pathlib import Path
import secrets
import time

from flask import Flask, jsonify, render_template, request, send_from_directory
from werkzeug.exceptions import RequestEntityTooLarge

from model_generator import ModelGenerationError, generate_relief_obj


BASE_DIR = Path(__file__).resolve().parent
GENERATED_DIR = BASE_DIR / "generated"
GENERATED_DIR.mkdir(exist_ok=True)

ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
MAX_UPLOAD_MB = 50

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024


def allowed_image(filename):
    return Path(filename).suffix.lower() in ALLOWED_EXTENSIONS


def read_int(name, default, minimum, maximum):
    try:
        value = int(request.form.get(name, default))
    except (TypeError, ValueError):
        value = default
    return max(minimum, min(maximum, value))


def read_float(name, default, minimum, maximum):
    try:
        value = float(request.form.get(name, default))
    except (TypeError, ValueError):
        value = default
    return max(minimum, min(maximum, value))


@app.get("/")
def index():
    return render_template("index.html")


@app.errorhandler(RequestEntityTooLarge)
def upload_too_large(_error):
    return jsonify({"error": f"Image is too large. Please use an image under {MAX_UPLOAD_MB} MB."}), 413


@app.post("/api/generate")
def generate_model():
    image = request.files.get("image")
    if not image or image.filename == "":
        return jsonify({"error": "Choose an image first."}), 400

    if not allowed_image(image.filename):
        return jsonify({"error": "Use PNG, JPG, WEBP, or BMP."}), 400

    detail = read_int("detail", 96, 32, 180)
    depth = read_float("depth", 0.55, 0.05, 2.0)
    smoothing = read_int("smoothing", 1, 0, 6)
    base_thickness = read_float("baseThickness", 0.08, 0.0, 0.5)
    invert = request.form.get("invert") == "true"

    token = secrets.token_urlsafe(8)
    filename = f"image_model_{int(time.time())}_{token}.obj"
    output_path = GENERATED_DIR / filename

    try:
        obj_text, stats = generate_relief_obj(
            image.stream,
            output_path=output_path,
            detail=detail,
            depth=depth,
            smoothing=smoothing,
            base_thickness=base_thickness,
            invert=invert,
        )
    except ModelGenerationError as exc:
        return jsonify({"error": str(exc)}), 400

    return jsonify(
        {
            "obj": obj_text,
            "filename": filename,
            "downloadUrl": f"/download/{filename}",
            "stats": stats,
        }
    )


@app.get("/download/<path:filename>")
def download_model(filename):
    return send_from_directory(GENERATED_DIR, filename, as_attachment=True)


if __name__ == "__main__":
    app.run(debug=True, use_reloader=False)

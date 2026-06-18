# Image to 3D Model Starter

A small Flask website that turns an uploaded 2D image into an interactive 3D relief model. The model is generated in Python as an OBJ file, previewed in the browser with WebGL, and can be downloaded.

This starter creates a height-map style model from image brightness. It is a practical local baseline; a later version can replace the generator with an AI depth model or image-to-3D pipeline.

## Run in VS Code

1. Open this folder in VS Code.
2. Open the terminal.
3. Create and activate a virtual environment:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

4. Install dependencies:

```powershell
pip install -r requirements.txt
```

5. Start the website:

```powershell
python app.py
```

6. Open `http://127.0.0.1:5000` in your browser.

## What It Does

- Accepts PNG, JPG, WEBP, and BMP images.
- Converts image brightness into 3D height.
- Builds a closed OBJ mesh with a base.
- Shows the model in an interactive WebGL viewer.
- Downloads the generated `.obj` file.

## Project Files

- `app.py` runs the Flask website and API.
- `model_generator.py` converts images into OBJ meshes.
- `templates/index.html` is the main page.
- `static/css/styles.css` contains the app styling.
- `static/js/viewer.js` handles upload, preview, WebGL rendering, and download.

"""Rebuild the garment's registered illumination maps with Pillow and NumPy."""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


ASSETS = Path(__file__).resolve().parents[1] / "public" / "assets"


def fold_weight(x, y, path, width):
    """Taper the measured contrast enhancement along a fold in flat-lay units."""
    rows, columns = np.asarray(path).T
    center = np.interp(y, rows, columns)
    phase = np.clip((y - rows[0]) / (rows[-1] - rows[0]), 0, 1)
    return np.exp(-0.5 * ((x - center) / width) ** 2) * np.sin(np.pi * phase) ** 0.8


def bake(side):
    source = "studio" if side == "front" else "back"
    rgb = np.asarray(Image.open(ASSETS / f"pullover-{source}.webp").convert("RGB"), dtype=np.float32)
    mask = Image.open(ASSETS / f"pullover-{side}-mask.png").convert("L")
    luminance = 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]
    masked = Image.fromarray(np.rint(luminance * np.asarray(mask) / 255).astype(np.uint8))

    def smooth(radius):
        blur = ImageFilter.GaussianBlur(radius)
        values = np.asarray(masked.filter(blur), dtype=np.float32)
        coverage = np.asarray(mask.filter(blur), dtype=np.float32)
        return 255 * values / np.maximum(1, coverage)

    # Retain the full drape and the narrowest creases while discarding the
    # source wool's stitch relief. Normalization excludes the tabletop.
    broad = smooth(18)
    detail = smooth(4) - broad
    weight = 0.25 + 0.40 * np.clip((-detail - 3) / 8, 0, 1)
    neutral = 185 if side == "front" else 189
    form = np.where(np.asarray(mask.filter(ImageFilter.GaussianBlur(18))) > 5, broad + detail * weight, neutral)

    y, x = np.mgrid[:form.shape[0], :form.shape[1]] * 540 / form.shape[0]
    # These measured paths also guide the course easing in garment-layout.ts.
    zones = [
        (1.55, 34, [(224, 164), (270, 183), (325, 199), (380, 216), (427, 225)]),
        (1.80, 28, [(155, 339), (255, 353), (325, 372), (390, 383), (425, 390)]),
        (1.45, 20, [(350, 130), (377, 145), (401, 158), (425, 170)]),
        (0.65, 16, [(75, 209), (120, 164), (175, 140), (225, 128), (285, 117), (337, 114)]),
        (0.80, 16, [(75, 331), (120, 374), (175, 388), (225, 400), (285, 410), (337, 413)]),
    ]
    accent = np.maximum.reduce([strength * fold_weight(x, y, path, width) for strength, width, path in zones])
    form += accent * (form - neutral)
    result = Image.fromarray(np.uint8(np.rint(np.clip(form, 0, 255))))
    result.resize((540, 540), Image.Resampling.LANCZOS).save(
        ASSETS / f"pullover-{side}-light.webp", lossless=True, method=6
    )


if __name__ == "__main__":
    for garment_side in ("front", "back"):
        bake(garment_side)

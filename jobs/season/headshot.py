"""Turns one player photo into the 400 px WebP cutout the graphics use.

    python3 headshot.py <photo> <out.webp>

A photo that already has a transparent background (ESPN's do) is only cropped. A photo
with a background goes through rembg first. rembg is only imported when it is needed, so
a run with nothing but ESPN photos needs Pillow alone.

The crop is the same for everyone: it starts at the top of the player (the top of the
non-transparent area), is as wide as the player, and is 3 units tall for every 4 wide. The
result is resized to 400 px wide, so every cutout is 400 x 300 and the graphics can rely on
that. (ESPN's photos are wide busts, so this fits them without empty space; a taller photo is
cut off below the chest.) Prints one line of JSON, and exits 1 with a message on stderr when it cannot.
"""
import io
import json
import sys

from PIL import Image

WIDTH = 400
RATIO = 3 / 4  # height over width
# A pixel is part of the player when it is at least this opaque.
SOLID = 16
# A photo counts as already cut out when this share of it is see-through.
CUT_OUT_SHARE = 0.05


def has_background(image):
    """True when the photo is a flat picture with no real transparency."""
    if "A" not in image.getbands():
        return True
    alpha = image.getchannel("A")
    see_through = sum(alpha.histogram()[:250])
    return see_through < alpha.width * alpha.height * CUT_OUT_SHARE


# A small model made for people (176 MB, Apache 2.0). rembg's own default is a 1 GB model with a
# non-commercial license, so the model is named here and never left to rembg's default.
MODEL = "u2net_human_seg"


def remove_background(image):
    try:
        from rembg import new_session, remove
    except ImportError:
        raise SystemExit(
            "this photo has a background and rembg is not installed (pip install rembg)"
        )
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return Image.open(
        io.BytesIO(remove(buffer.getvalue(), session=new_session(MODEL)))
    ).convert("RGBA")


def crop_to_player(image):
    """The fixed-ratio crop from the top of the player. Empty space below is transparent."""
    box = image.getchannel("A").point(lambda v: 255 if v >= SOLID else 0).getbbox()
    if box is None:
        raise SystemExit("the photo has nothing in it after the background was removed")
    left, top, right, bottom = box
    crop_width = right - left
    crop_height = round(crop_width * RATIO)
    canvas = Image.new("RGBA", (crop_width, crop_height), (0, 0, 0, 0))
    canvas.paste(image.crop((left, top, right, min(top + crop_height, image.height))), (0, 0))
    return canvas.resize((WIDTH, round(WIDTH * RATIO)), Image.LANCZOS)


def process(source, target):
    image = Image.open(source)
    image.load()
    image = image.convert("RGBA")
    removed = has_background(image)
    if removed:
        image = remove_background(image)
    result = crop_to_player(image)
    result.save(target, "WEBP", quality=88, method=6)
    return {"ok": True, "removedBackground": removed, "width": result.width, "height": result.height}


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("usage: headshot.py <photo> <out.webp>")
    try:
        print(json.dumps(process(sys.argv[1], sys.argv[2])))
    except (OSError, ValueError) as error:  # unreadable or broken image
        raise SystemExit(f"cannot read the photo: {error}")

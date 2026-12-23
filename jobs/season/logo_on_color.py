"""Finds school logos that vanish on their own team color, and says what to draw instead.

    python3 logo_on_color.py < teams.json

Reads a JSON list of {"id", "color", "primary", "onDark", "out"} (file paths; onDark may be null) and
prints one line of JSON: {"<id>": "primary" | "onDark" | "made"}. A logo vanishes when almost none of it
differs from the color. Then the school's own version for dark backgrounds is used if that one shows,
and if not, a one-color copy (white, or near black on a light color) is written to "out". A team whose
file cannot be read is left out. Needs Pillow alone.
"""
import json
import sys

from PIL import Image

# How far apart two colors are, in RGB, before the eye tells them apart at a glance.
FAR = 60
# A logo shows when at least this share of it is that far from the team color. A logo with a thin
# outline in another color is about a quarter, and reads.
SHOWS = 0.1
SOLID = 128


def parse(color):
    value = color.lstrip("#")
    if len(value) == 3:
        value = "".join(c * 2 for c in value)
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def shows(path, color):
    image = Image.open(path).convert("RGBA")
    image.thumbnail((96, 96))
    data = image.tobytes()
    solid = far = 0
    for i in range(0, len(data), 4):
        if data[i + 3] < SOLID:
            continue
        solid += 1
        if sum((data[i + k] - color[k]) ** 2 for k in range(3)) > FAR * FAR:
            far += 1
    return solid > 0 and far / solid >= SHOWS


def one_color(source, target, color):
    """The logo's own shape in white, or in near black when the team color is light."""
    alpha = Image.open(source).convert("RGBA").getchannel("A")
    light = 0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2] > 160
    result = Image.new("RGBA", alpha.size, (17, 17, 17, 0) if light else (255, 255, 255, 0))
    result.putalpha(alpha)
    result.save(target, "PNG", optimize=True)


def choose(team):
    color = parse(team["color"])
    if shows(team["primary"], color):
        return "primary"
    if team.get("onDark") and shows(team["onDark"], color):
        return "onDark"
    one_color(team["primary"], team["out"], color)
    return "made"


if __name__ == "__main__":
    answers = {}
    for item in json.load(sys.stdin):
        try:
            answers[item["id"]] = choose(item)
        except (OSError, ValueError):
            pass
    print(json.dumps(answers))

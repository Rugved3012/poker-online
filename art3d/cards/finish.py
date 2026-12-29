"""Run with Python, Pillow and NumPy to rebuild from the upright print masters."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
PAPER = (251, 248, 241)
BLACK, RED, GOLD, BLUE = (15, 14, 18), (190, 16, 32), (250, 196, 31), (17, 49, 123)
INKS = np.array([BLACK, RED, GOLD, BLUE, PAPER], dtype=np.uint8)
LANCZOS = Image.Resampling.LANCZOS


def double(top):
    return Image.fromarray(np.vstack((top, top[::-1, ::-1])))


def court(im):
    # Separate the original flat inks before reducing, preserving fine outlines.
    r, g, b = np.asarray(im, dtype=np.int16).transpose(2, 0, 1)
    idx = np.select([r+g+b < 115, b > r+34, r < 105, g < 103, b < 135],
                    [0, 3, 0, 1, 2], default=4)
    panel = Image.fromarray(INKS[idx]).resize((1488, 1248), LANCZOS)
    # A sloping lozenge braid covers both cut edges.
    draw = ImageDraw.Draw(panel)
    for width, color in [(96, BLACK), (80, GOLD), (62, BLACK)]:
        draw.line([(-16, 1247), (1504, 1152)], color, width)
    for x in range(-48, 1550, 88):
        y = 1199.5 - (x-743.5)/16
        for size, color in [(32, GOLD), (20, RED)]:
            draw.polygon([(x-size,y+2),(x,y-size*.8),(x+size,y-2),(x,y+size*.8)],color)
        draw.ellipse((x+35,y-12,x+53,y+6), PAPER)
    # Join along the braid axis, then enforce pixel identity after filtering.
    y, x = np.ogrid[1152:1248, 0:1488]
    upper = np.asarray(panel)
    full = np.vstack((upper, upper[:1152][::-1, ::-1]))
    full[1152:1248] = np.where((y + (x-743.5)/16 < 1199.5)[...,None],
                                upper[1152:], upper[1152:][::-1, ::-1])
    return double(np.asarray(Image.fromarray(full).resize((744, 1200), LANCZOS))[:600])


def back(im):
    green = im.getchannel('G')
    box = green.point(lambda n: 255 if n < 150 else 0).getbbox()
    g = np.asarray(green.crop(box).resize((900, 1260), LANCZOS), float)
    ink = np.clip((244-g)/211, 0, 1)
    rgb = PAPER + ink[..., None] * (np.array([122,31,43])-PAPER)
    result = Image.new('RGB', (1000, 1400), PAPER)
    quarter = np.rint(rgb[:630,:450]).astype('uint8')
    result.paste(double(np.hstack((quarter, quarter[:,::-1]))), (50,70))
    return result


sheet = Image.new('RGB', (1350, 970), '#293336')
for i, name in enumerate([f'{rank}-{s}' for rank in 'KQJ' for s in 'shdc'] + ['back']):
    with Image.open(ROOT / 'masters' / (name+'.png')) as src:
        card = (back if name == 'back' else court)(src.convert('RGB'))
    card.save(ROOT / (name+'.png'))
    assert np.array_equal(np.asarray(card), np.asarray(card)[::-1, ::-1])
    if i < 12:
        sheet.paste(card.resize((186,300), LANCZOS), (18+204*(i%4), 17+318*(i//4)))
    else:
        sheet.paste(card.resize((500,700), LANCZOS), (832,135))
sheet.save(ROOT / 'sheet.jpg', quality=96, subsampling=0)

from PIL import Image, ImageDraw
import math, os
os.makedirs('assets', exist_ok=True)
for size in (180, 192, 512):
    img = Image.new('RGB', (size, size), '#08060a')
    d = ImageDraw.Draw(img)
    cx = cy = size / 2
    r = size * .31
    d.ellipse((cx-r,cy-r,cx+r,cy+r), fill='#171018', outline='#6d3d51', width=max(2,size//128))
    colors = ['#f5b4c2','#f5d0b1','#b8cadf','#d7bde1','#b8d2c1']
    for i in range(42):
        y = 1 - 2*(i+.5)/42
        theta = math.pi*(3-math.sqrt(5))*i
        rr = math.sqrt(max(0,1-y*y))
        x = math.cos(theta)*rr
        z = math.sin(theta)*rr
        if z < -.15: continue
        px = cx + x*r*.82
        py = cy + y*r*.82
        s = size*(.045 + .018*(z+1)/2)
        d.rounded_rectangle((px-s/2,py-s/2,px+s/2,py+s/2), radius=max(1,size//180), fill=colors[i%len(colors)], outline='#fff7fa', width=max(1,size//256))
    d.ellipse((cx-size*.05,cy-size*.05,cx+size*.05,cy+size*.05), fill='#ef98ae')
    img.save(f'assets/icon-{size}.png', optimize=True)

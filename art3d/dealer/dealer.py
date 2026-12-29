from PIL import Image,ImageDraw,ImageFilter
import numpy as np
src=Image.open('m015_body_color.png')
a=np.array(src)
y,x=np.ogrid[:2048,:2048]
u=np.minimum(x,2047-x)
v=a[:,:,1].astype('f')
skin=(y>=1699)&(u<516)&(a[:,:,0].astype(int)>v+25)
bg=~a.any(2)
out='m015_body_color_dealer.png'
im=Image.open(out)
b=np.array(im)
print(np.sum(bg!=~b.any(2)),np.sum(a[skin]!=b[skin]))
assert im.size==src.size and np.array_equal(b[skin],a[skin]) and np.array_equal(bg,~b.any(2))
# Overlay source edges in red and candidate edges in cyan; matches appear white.
def edges(rgb,threshold):
 g=rgb[:,:,1].astype('i2')
 return np.maximum(abs(np.diff(g,axis=0,prepend=0)),abs(np.diff(g,axis=1,prepend=0)))>=threshold
reference=edges(a,7)
reference[1173:1246,956:1093]=False
for label,rgb in [('final',b)]:
 candidate=edges(rgb,2)
 overlay=np.stack([reference,candidate,candidate],2).astype('uint8')*255
 near=np.array(Image.fromarray(overlay[:,:,1]).filter(ImageFilter.MaxFilter(7)))
 print(label,reference.sum(), 'missing at same pixel',np.sum(reference&~candidate),'beyond 3px',np.sum(reference&(near==0)))
print('hand pixels',skin.sum())


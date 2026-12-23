import pymupdf,sys,os,glob
d=sys.argv[1]; os.makedirs(d,exist_ok=True)
for f in glob.glob(d+'/*.png'): os.remove(f)
doc=pymupdf.open('main.pdf'); print(len(doc)); n=6
for s in range(0,len(doc),n):
    ps=[doc[i].get_pixmap(dpi=66) for i in range(s,min(s+n,len(doc)))]
    W=pymupdf.open(); pg=W.new_page(width=3*ps[0].width,height=2*ps[0].height)
    for k,p in enumerate(ps):
        x=(k%3)*p.width;y=(k//3)*p.height; pg.insert_image(pymupdf.Rect(x,y,x+p.width,y+p.height),pixmap=p); pg.draw_rect(pymupdf.Rect(x,y,x+p.width,y+p.height),color=(.6,.6,.6))
    pg.get_pixmap(dpi=72).save(f'{d}/s{s//n:02d}.png')

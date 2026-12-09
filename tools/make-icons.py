import zlib, struct, sys, os
def rr(x,y,x0,y0,x1,y1,r):
    cx=min(max(x,x0+r),x1-r); cy=min(max(y,y0+r),y1-r)
    return (x-cx)**2+(y-cy)**2
def px(x,y,S):
    u=x/S*512; v=y/S*512
    col=(255,210,63)
    for (x0,fill) in ((40,(255,77,77)),(282,(47,123,255))):
        d=rr(u,v,x0,150,x0+190,370,40)
        if d<=(40+11)**2: col=(27,27,47)
        if d<=(40-11)**2 and x0<=u<=x0+190 or d<=(40-11)**2 and 150<=v<=370: 
            if d<=(40-11)**2: col=fill
    d=(u-256)**2+(v-256)**2
    if d<=75**2: col=(27,27,47)
    if d<=53**2: col=(255,255,255)
    if d<=18**2: col=(27,27,47)
    return col
def png(S,path):
    raw=b''
    for y in range(S):
        raw+=b'\0'+b''.join(bytes(px(x+.5,y+.5,S)) for x in range(S))
    def ch(t,d): 
        c=struct.pack('>I',len(d))+t+d
        return c+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
    open(path,'wb').write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',S,S,8,2,0,0,0))+ch(b'IDAT',zlib.compress(raw,9))+ch(b'IEND',b''))
for s in (180,192,512): png(s,os.path.join(os.path.dirname(__file__),'..','icons',f'icon-{s}.png'))

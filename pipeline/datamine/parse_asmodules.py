import struct,sys
class E(Exception):pass
d=open(sys.argv[1],'rb').read(); pos=24; trace=[]
def i32():
    global pos
    v=struct.unpack_from('<i',d,pos)[0]; pos+=4; return v
def u64():
    global pos
    v=struct.unpack_from('<Q',d,pos)[0]; pos+=8; return v
def b():
    v=i32()
    if v not in(0,1): raise E(f'bool {v} @{pos-4:#x}')
    return v
def cnt(m=200000):
    v=i32()
    if not 0<=v<=m: raise E(f'count {v} @{pos-4:#x}')
    return v
def sia():
    global pos
    n=cnt(1000000)
    if not n: return ''
    s=d[pos:pos+n]
    if d[pos+n]!=0 or 0 in s: raise E(f'sia @{pos-4:#x}')
    pos+=n+1; return s.decode('cp1252','replace')
def fstr():
    global pos
    n=i32(); 
    if n<0 or n>100000: raise E(f'fstr {n} @{pos-4:#x}')
    s=d[pos:pos+n-1] if n else b''; pos+=n; return s.decode('cp1252','replace')
def u8():
    global pos
    v=d[pos]; pos+=1; return v
def dt():
    t=u64(); tok=u8(); m=u8(); return (t,tok,m)
def arr(f): return [f() for _ in range(cnt())]
def func():
    f={}
    f['name']=sia(); f['ns']=sia(); f['ret']=dt(); arr(dt); arr(sia); arr(i32); arr(sia); f['traits']=i32()
    f['bc']=arr(i32); f['bcrefs']=arr(i32); i32(); arr(u64); arr(i32); i32(); arr(i32);arr(i32);arr(i32); i32();f['id']=i32();i32(); arr(i32)
    f['uf']=u8()
    if f['uf']:
        sia(); arr(sia); arr(sia); i32()
    return f
def prop():
    n=sia(); t=dt(); m=i32()
    if m&4:
        arr(sia);arr(sia)
        if m&(1<<12): u8()
    return (n,t,m)
def cls():
    c={'name':sia(),'ns':sia(),'flags':i32()}
    c['props']=arr(prop); c['methods']=arr(func); arr(i32); u64(); u64(); c['ctors']=arr(func); arr(u64); arr(u64); arr(func); arr(i32)
    if b():
        c['super']=sia(); c['codesuper']=sia(); [b() for _ in range(7)]; sia(); sia(); b(); arr(sia); arr(sia); sia()
    return c
def enum(): sia();sia();arr(sia);arr(i32)
def glob():
    sia();sia();dt()
    if not b():
        if b(): u64()
        else: b(); func()
def imp(): sia();sia();sia();arr(dt);arr(i32);arr(sia);dt()
def module():
    m={'name':sia()}; m['fns']=arr(func); m['classes']=arr(cls); arr(enum); arr(glob)
    sia(); arr(sia); arr(sia); m['file']=sia(); arr(sia); return m
n=struct.unpack_from('<I',d,20)[0]; mods=[]; start=pos
try:
    for i in range(n):
        start=pos; key=fstr(); mods.append((key,start,module()))
    print('OK modules',n,'end',hex(pos),'size',hex(len(d)))
except (E,struct.error,IndexError) as e:
    print('FAIL module index',len(mods),'start',hex(start),'at',hex(pos),e)
    if len(mods): print('prev',mods[-1][0])

def tmap(k,v): return dict((k(),v()) for _ in range(cnt(5000000)))
types=tmap(u64, lambda:(sia(),sia(),sia(),arr(dt)))
tid=tmap(i32,u64)
funs=tmap(u64, lambda:(sia(),sia(),sia(),b(),b(),u64(),arr(dt),dt()))
fid=tmap(i32,u64)
globs=tmap(u64, lambda:(sia(),sia(),sia(),b()))
names=arr(sia)
propsref=tmap(u64, lambda:(sia(),i32()))
print('tail: types',len(types),'typeids',len(tid),'funcs',len(funs),'funcids',len(fid),'globals',len(globs),'names',len(names),'props',len(propsref),'EOF',pos==len(d))
ni=0;ex=[];cls_n=0
for key,_,m in mods:
    for c in m['classes']:
        cls_n+=1
        for f in c['methods']:
            if f['name']=='__InitDefaults':
                ni+=1; ex.append((key,c,f))
print('classes',cls_n,'InitDefaults',ni)

def lum(h):
    h=h.lstrip('#'); r,g,b=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    f=lambda c: c/12.92 if c<=0.03928 else ((c+0.055)/1.055)**2.4
    return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)
def cr(a,b):
    l1,l2=sorted([lum(a),lum(b)],reverse=True); return (l1+0.05)/(l2+0.05)
cur=[("text on ivory","#252B2A","#FAF8F2",4.5),("muted on ivory","#5F6664","#FAF8F2",4.5),("muted on white","#5F6664","#FFFFFF",4.5),("white on teal","#FFFFFF","#176B5B",4.5),
("charcoal on saffron","#252B2A","#E8A23A",4.5),("teal on ivory (links)","#176B5B","#FAF8F2",4.5),("teal on softGreen (Filed chip)","#176B5B","#DDF3E5",4.5),
("danger on white","#B3261E","#FFFFFF",4.5),("danger on ivory","#B3261E","#FAF8F2",4.5),("saffron border on white (chip, 3:1)","#E8A23A","#FFFFFF",3),
("input border #E8E4DB on ivory/white (3:1)","#E8E4DB","#FFFFFF",3),("card border on ivory (3:1)","#E8E4DB","#FAF8F2",3),
("hero body #D9EEE8 on teal","#D9EEE8","#176B5B",4.5),("hero practice #BFE3D8 on teal","#BFE3D8","#176B5B",4.5),("kicker charcoal on saffron","#252B2A","#E8A23A",4.5),
("placeholder muted on white","#5F6664","#FFFFFF",4.5),("disabled Send (saffron 40% on white)","#E8A23A","#FFFFFF",1),
("white on saffron","#FFFFFF","#E8A23A",4.5),("teal on teal-blob hero stat saffron on teal","#E8A23A","#176B5B",3),("onSecondary charcoal on saffron final CTA","#252B2A","#E8A23A",4.5)]
print("CURRENT")
for n,a,b,t in cur: c=cr(a,b); print(f"{n:55s} {a} on {b} = {c:5.2f}  need {t}  {'PASS' if c>=t else 'FAIL'}")
new=[("ink on paper","#1B2321","#FBF8F1",7),("ink on surface","#1B2321","#FFFFFF",7),("muted on paper","#56605C","#FBF8F1",4.5),("muted on white","#56605C","#FFFFFF",4.5),("muted on sunk #F1EDE2","#56605C","#F1EDE2",4.5),
("white on primary #0F5C58","#FFFFFF","#0F5C58",7),("white on primary pressed #0A4541","#FFFFFF","#0A4541",7),("primary on paper (links)","#0F5C58","#FBF8F1",7),
("ink on haldi #F2B134 (attention fill)","#1B2321","#F2B134",7),("amber-text #7A4E00 on amber tint #FFF3D9","#7A4E00","#FFF3D9",4.5),("amber-text on white","#7A4E00","#FFFFFF",4.5),
("amber edge #C98A12 on white (3:1 non-text)","#C98A12","#FFFFFF",3),
("progress indigo #33449B on white","#33449B","#FFFFFF",4.5),("indigo on tint #E8ECFA","#33449B","#E8ECFA",4.5),
("success #1D6F37 on tint #E2F3E7","#1D6F37","#E2F3E7",4.5),("success on white","#1D6F37","#FFFFFF",4.5),
("danger #B42318 on white","#B42318","#FFFFFF",4.5),("danger on tint #FDECEA","#B42318","#FDECEA",4.5),("white on danger","#FFFFFF","#B42318",4.5),
("input border #8C9692 on white (3:1)","#8C9692","#FFFFFF",3),("card border #E4DFD3 (decorative only)","#E4DFD3","#FBF8F1",1),
("on-dark #E6F2EF on primary","#E6F2EF","#0F5C58",4.5),("haldi #F2B134 on primary (non-text 3:1)","#F2B134","#0F5C58",3),
("disabled text #7A847F on #E9E5DA (info only)","#7A847F","#E9E5DA",1)]
print("\nPROPOSED")
for n,a,b,t in new: c=cr(a,b); print(f"{n:55s} {a} on {b} = {c:5.2f}  need {t}  {'PASS' if c>=t else 'FAIL'}")

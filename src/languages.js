// The main languages of each country (ISO 3166 code → ISO 639 language codes, most widely used first).
// Used on the global admin page to count which languages would help the most hubs, before choosing
// which ones to translate Hubkeeper into. Kept to the languages used in government, schools and
// business; a country's many local languages aren't all listed.
const L = `
af:ps,fa ax:sv al:sq dz:ar,fr as:en,sm ad:ca,es,fr ao:pt ai:en ag:en ar:es am:hy aw:nl,pap au:en at:de az:az
bs:en bh:ar,en bd:bn bb:en by:be,ru be:nl,fr,de bz:en,es bj:fr bm:en bt:dz bo:es,qu,ay bq:nl,pap ba:bs,hr,sr bw:en,tn
br:pt io:en bn:ms,en bg:bg bf:fr bi:rn,fr,en cv:pt kh:km cm:fr,en ca:en,fr ky:en cf:fr,sg td:fr,ar cl:es cn:zh cx:en
cc:en co:es km:ar,fr cg:fr cd:fr,sw,ln ck:en cr:es ci:fr hr:hr cu:es cw:nl,pap cy:el,tr cz:cs dk:da dj:fr,ar dm:en
do:es ec:es eg:ar sv:es gq:es,fr,pt er:ti,ar,en ee:et sz:en,ss et:am fk:en fo:fo,da fj:en,fj fi:fi,sv fr:fr gf:fr pf:fr
ga:fr gm:en ge:ka de:de gh:en gi:en gr:el gl:kl,da gd:en gp:fr gu:en,ch gt:es gg:en gn:fr gw:pt gy:en ht:fr,ht va:it,la
hn:es hk:zh,en hu:hu is:is in:hi,en id:id ir:fa iq:ar,ku ie:en,ga im:en il:he,ar it:it jm:en jp:ja je:en jo:ar kz:kk,ru
ke:sw,en ki:en kp:ko kr:ko kw:ar kg:ky,ru la:lo lv:lv lb:ar,fr ls:en,st lr:en ly:ar li:de lt:lt lu:lb,fr,de mo:zh,pt
mg:mg,fr mw:en,ny my:ms,en mv:dv ml:fr mt:mt,en mh:en,mh mq:fr mr:ar,fr mu:en,fr yt:fr mx:es fm:en md:ro mc:fr mn:mn
me:sr,bs ms:en ma:ar,fr mz:pt mm:my na:en nr:en,na np:ne nl:nl nc:fr nz:en,mi ni:es ne:fr ng:en nu:en nf:en mk:mk
mp:en,ch no:no om:ar pk:ur,en pw:en ps:ar pa:es pg:en,tpi py:es,gn pe:es ph:fil,en pn:en pl:pl pt:pt pr:es,en qa:ar
re:fr ro:ro ru:ru rw:rw,en,fr bl:fr sh:en kn:en lc:en mf:fr pm:fr vc:en ws:sm,en sm:it st:pt sa:ar sn:fr rs:sr sc:en,fr
sl:en sg:en,ms,zh,ta sx:nl,en sk:sk si:sl sb:en so:so,ar za:en,zu,xh,af ss:en es:es lk:si,ta sd:ar,en sr:nl se:sv
ch:de,fr,it sy:ar tw:zh tj:tg,ru tz:sw,en th:th tl:pt,tet tg:fr tk:en to:to,en tt:en tn:ar,fr tr:tr tm:tk tc:en tv:en
ug:en,sw ua:uk ae:ar,en gb:en us:en uy:es uz:uz vu:bi,en,fr ve:es vn:vi vg:en vi:en wf:fr eh:ar ye:ar zm:en zw:en,sn
xk:sq,sr sj:no
`;
const MAP = Object.fromEntries(L.trim().split(/\s+/).map(x => { const [c, l] = x.split(':'); return [c, l.split(',')]; }));
export const languagesOf = code => MAP[String(code || '').toLowerCase()] || [];
let names = null;
export function languageName(code) {
  try { names ||= new Intl.DisplayNames(['en'], { type: 'language' }); return names.of(code) || code; } catch { return code; }
}

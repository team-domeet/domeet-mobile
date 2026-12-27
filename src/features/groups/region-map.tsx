import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { ThemedText as Text } from '@/components/themed-text';
import { GroupRequestError, getBoundary, type Boundary, type MapRegion } from './group-api';

// Local SVG only. No account, device coordinates or remote scripts enter the WebView.
const source = { html: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
body{margin:0;background:#eaf4fa;overflow:hidden;touch-action:none;user-select:none}
svg{width:100vw;height:100vh;display:block}
path{fill:#f8faf7;stroke:#b9c7c9;stroke-width:1;vector-effect:non-scaling-stroke;fill-rule:evenodd}
path.active{fill:#ffbbaa;fill-opacity:.75;stroke:#ff5939;stroke-width:2}
button{position:absolute;border:0;background:white;color:#1c3144;border-radius:18px;padding:6px 9px;font:600 12px sans-serif;box-shadow:0 2px 7px #23354926;white-space:nowrap;transform:translate(-50%,-50%)}
button.active{color:white;background:#ff5939;z-index:1}
</style><svg><g></g></svg><div></div>
<script>
const layer=document.querySelector('g'),labels=document.querySelector('div');
let zoom=1,x=0,y=0,drag=null,moved=false;
function draw(){
 layer.setAttribute('transform','translate('+x+' '+y+') scale('+zoom+')');
 const boxes=[];
 for(const el of [...labels.children].sort((a,b)=>b.classList.contains('active')-a.classList.contains('active'))){
  const left=x+zoom*el.dataset.x,top=y+zoom*el.dataset.y;
  el.style.left=left+'px';el.style.top=top+'px';
  const w=el.offsetWidth/2+2;
  const hide=left<w||left>innerWidth-w||top<14||top>innerHeight-15||boxes.some(b=>Math.abs(left-b.left)<w+b.w&&Math.abs(top-b.top)<30);
  el.style.visibility=hide?'hidden':'visible';
  if(!hide)boxes.push({left,top,w});
 }
}
let previous=[];
function highlight(codes){
 const added=codes.find(c=>!previous.includes(c));
 previous=codes;
 const target=[...labels.children].find(el=>el.dataset.code===added);
 if(target){
  zoom=Math.max(zoom,2.3);
  x=Math.min(0,Math.max(innerWidth*(1-zoom),innerWidth/2-zoom*target.dataset.x));
  y=Math.min(0,Math.max(innerHeight*(1-zoom),innerHeight/2-zoom*target.dataset.y));
 }
 for(const el of document.querySelectorAll('[data-code]'))el.classList.toggle('active',codes.includes(el.dataset.code));
 draw();
}
function render(data){
 let west=Infinity,east=-Infinity,north=-Infinity,south=Infinity;
 for(const r of data)for(const ring of r.rings)for(const [a,b] of ring){
  west=Math.min(west,a);east=Math.max(east,a);north=Math.max(north,b);south=Math.min(south,b);
 }
 const scale=Math.min((innerWidth-35)/((east-west)*.8),(innerHeight-52)/(north-south));
 const X=a=>((a-(west+east)/2)*scale*.8+innerWidth/2).toFixed(2);
 const Y=b=>(((north+south)/2-b)*scale+innerHeight/2).toFixed(2);
 layer.replaceChildren();labels.replaceChildren();
 for(const r of data){
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d',r.rings.map(ring=>'M'+ring.map(([a,b])=>X(a)+','+Y(b)).join('L')+'Z').join(''));
  path.dataset.code=r.code;layer.append(path);
  const btn=document.createElement('button');btn.textContent=r.name;btn.dataset.code=r.code;
  btn.dataset.x=X(r.longitude);btn.dataset.y=Y(r.latitude);labels.append(btn);
 }
 draw();
}
function magnify(f){
 const next=Math.max(1,Math.min(32,zoom*f));
 x=next===1?0:innerWidth/2+(x-innerWidth/2)*next/zoom;
 y=next===1?0:innerHeight/2+(y-innerHeight/2)*next/zoom;zoom=next;draw();
}
document.onpointerdown=e=>{drag=[e.clientX-x,e.clientY-y];moved=false};
document.onpointermove=e=>{
 if(!drag)return;
 const a=e.clientX-drag[0],b=e.clientY-drag[1];
 if(!moved&&Math.hypot(a-x,b-y)<6)return;
 moved=true;x=Math.min(0,Math.max(innerWidth*(1-zoom),a));y=Math.min(0,Math.max(innerHeight*(1-zoom),b));draw();
};
document.onpointerup=document.onpointercancel=()=>{drag=null};
document.onclick=e=>{if(!moved&&e.target.dataset.code)window.ReactNativeWebView.postMessage(e.target.dataset.code)};
</script>` };

type Props = {
  cache: Map<string, Boundary>;
  token: string; rows: MapRegion[]; selected: Set<string>; onToggle: (code: string) => void;
  onExpired: () => Promise<void>; locating: boolean; onLocate: () => void;
};

export function RegionMap({ token, rows, selected, onToggle, onExpired, locating, onLocate, cache }: Props) {
  const web = useRef<WebView<unknown>>(null);

  const [features, setFeatures] = useState<Boundary[]>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const results: Boundary[] = [];
    let cursor = 0;
    async function load() {
      while (!controller.signal.aborted && cursor < rows.length) {
        const row = rows[cursor++];
        const key = row.code + ':' + row.version;
        const data = cache.get(key) ?? await getBoundary(token, row.code, controller.signal);
        if (controller.signal.aborted) return;
        if (cache.size >= 100) cache.delete(cache.keys().next().value ?? '');
        cache.set(key, data);
        results.push(data);
      }
    }
    void Promise.all(Array.from({ length: 4 }, load)).then(() => {
      if (!controller.signal.aborted) setFeatures(results);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      controller.abort();
      if (reason instanceof GroupRequestError && reason.status === 401) void onExpired();
      setFailed(true);
    });
    return () => controller.abort();
  }, [token, rows, onExpired, retry, cache]);

  const data = useMemo(() => features?.map(({ id, geometry }) => {
    const row = rows.find(r => r.code === id);
    return { code: id, name: row?.name, longitude: row?.longitude, latitude: row?.latitude,
      rings: geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat() };
  }), [features, rows]);
  useEffect(() => {
    if (ready && data) web.current?.injectJavaScript('render(' + JSON.stringify(data) + ');true;');
  }, [ready, data]);
  useEffect(() => {
    if (ready && data) web.current?.injectJavaScript('highlight(' + JSON.stringify([...selected]) + ');true;');
  }, [ready, data, selected]);

  if (failed) return <Pressable style={s.center} onPress={() => { setReady(false); setFailed(false); setRetry(n => n + 1); }}>
    <Text>지도를 불러오지 못했어요. 다시 시도</Text>
  </Pressable>;
  if (!features) return <ActivityIndicator style={s.center} accessibilityLabel="지도 불러오는 중" />;
  return <View style={{ flex: 1 }}>
    <View style={{ flex: 1 }}>
    <WebView<unknown> ref={web} source={source} originWhitelist={['*']} scrollEnabled={false}
      onLoadEnd={() => setReady(true)} onError={() => setFailed(true)}
      onMessage={({ nativeEvent }) => {
        if (rows.some(r => r.code === nativeEvent.data)) onToggle(nativeEvent.data);
      }} />
    <Pressable accessibilityRole="button" disabled={locating} style={[s.button, s.location]} onPress={onLocate}>
      <Text style={s.text}>{locating ? '위치 확인 중…' : '◎  내 위치'}</Text>
    </Pressable>
    <View style={s.zoom}>{[1.6, 1 / 1.6].map(f =>
      <Pressable key={f} accessibilityLabel={f > 1 ? '확대' : '축소'} accessibilityRole="button"
        style={s.button} onPress={() => web.current?.injectJavaScript('magnify(' + f + ');true;')}>
        <Text style={s.symbol}>{f > 1 ? '+' : '−'}</Text>
      </Pressable>)}</View>
    </View>
    <Text style={s.credit}>{features[0]?.properties.attribution}</Text>
  </View>;
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  button: { backgroundColor: 'white', minWidth: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  location: { position: 'absolute', left: 14, bottom: 10, borderRadius: 22, paddingHorizontal: 14, elevation: 3 },
  zoom: { position: 'absolute', right: 14, bottom: 10, borderRadius: 20, overflow: 'hidden', elevation: 3, gap: 1, backgroundColor: '#E7EAEE' },
  text: { color: '#182737', fontSize: 14, fontWeight: '600' },
  symbol: { color: '#182737', fontSize: 24 },
  credit: { fontSize: 10, lineHeight: 14, paddingHorizontal: 8, color: '#4A5966', backgroundColor: '#F7FBFD' },
});

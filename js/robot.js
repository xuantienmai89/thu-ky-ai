/*!
 * Orion — Robot hình người 3D cạnh tên app (v6.6). Dựng bằng WebGL, không thư viện, không tải gì từ mạng.
 *  - Rảnh: nhìn quanh, chớp mắt, thở. Đang nghĩ: nghiêng đầu, mắt đảo, lõi trước ngực và tai chuyển vàng. Chạm vào: gật đầu, cười.
 *  - App ẩn hoặc khuất thì dừng; máy bật Giảm chuyển động thì đứng yên; máy không có WebGL thì vẽ hình phẳng.
 */
(function (root) {
    'use strict';
    const ease = x => x * x * (3 - 2 * x), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
    /** Dáng ở thời điểm t (giây). heat 0..1: mức đang nghĩ; joy 0..1: vừa được chạm */
    function pose(t, heat = 0, joy = 0) {
        const c = t % 4.3, d = t % 11.7, wink = x => x < .16 ? Math.sin(Math.PI * x / .16) : 0;
        const idle = .36 * Math.sin(t * .62) + .12 * Math.sin(t * 1.37 + 1), think = .26 * Math.sin(t * 1.9);
        return {
            yaw: (idle * (1 - heat) + think * heat) * (1 - joy), pitch: .05 * Math.sin(t * .9) * (1 - joy) - .16 * heat + .3 * joy * Math.sin(joy * Math.PI * 4), roll: .05 * Math.sin(t * .5) + .17 * heat * Math.sin(t * .8 + .6),
            blink: clamp(Math.max(wink(c), wink(d - .24)), 0, 1) * (1 - joy), gaze: .05 * heat * Math.sin(t * 5), breath: Math.sin(t * 1.7), joy: ease(clamp(joy * 3, 0, 1))
        };
    }
    if (typeof module !== 'undefined' && module.exports) { module.exports = { pose }; return; }

    const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
    const FRAG = `precision highp float;
uniform float R,T,H,B,J,G,Br;uniform vec3 A;
mat2 r2(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float ell(vec3 p,vec3 r){float k=length(p/r),m=length(p/(r*r));return k*(k-1.)/max(m,1e-4);}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float cyl(vec3 p,float r,float h){vec2 d=abs(vec2(length(p.yz),p.x))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.))-.025;}
vec3 hd(vec3 p){vec3 q=p-vec3(0.,.17+.012*Br,0.);q.y+=.42;q.xy=r2(A.z)*q.xy;q.yz=r2(A.y)*q.yz;q.xz=r2(A.x)*q.xz;q.y-=.42;return q;}
vec2 map(vec3 p){
 vec3 q=hd(p);
 float head=smin(ell(q-vec3(0.,.09,-.02),vec3(.47,.47,.48)),ell(q-vec3(0.,-.23,.07),vec3(.31,.31,.33)),.2);
 float visor=max(ell(q-vec3(0.,-.035,.13),vec3(.385,.385,.405)),.2-q.z);
 vec3 e=q;e.x=abs(e.x)-.455;float ear=cyl(e-vec3(0.,.02,0.),.105,.035);
 vec2 r=vec2(head,1.);if(visor<r.x)r=vec2(visor,2.);if(ear<r.x)r=vec2(ear,3.);
 vec3 b=p;b.y-=.012*Br;
 float neck=max(length(b.xz)-.155-.008*sin(b.y*80.),abs(b.y+.42)-.26);if(neck<r.x)r=vec2(neck,4.);
 vec3 s=b;s.x=abs(s.x);
 float body=smin(ell(b-vec3(0.,-1.10,0.),vec3(.70,.56,.42)),ell(s-vec3(.70,-.99,-.02),vec3(.27,.30,.27)),.10);
 if(body<r.x)r=vec2(body,5.);
 float col=length(vec2(length(b.xz*vec2(.86,1.))-.205,b.y+.585))-.034;if(col<r.x)r=vec2(col,4.);
 return r;}
vec3 nrm(vec3 p){vec2 e=vec2(.0012,-.0012);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float box(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
float soft(vec3 p,vec3 l){float r=1.,t=.05;for(int i=0;i<14;i++){float h=map(p+l*t).x;r=min(r,7.*h/t);t+=clamp(h,.04,.16);if(r<.02||t>1.6)break;}return clamp(r,0.,1.);}
vec3 room(vec3 d){float k=smoothstep(.10,.0,abs(d.y-.55-.25*d.x)-.13)*smoothstep(.75,.45,abs(d.x+.32));vec3 c=mix(vec3(.05,.12,.22),vec3(.42,.62,.85),smoothstep(-.5,.9,d.y));return c+vec3(1.,.98,.94)*k*1.25+vec3(.15,.75,1.)*smoothstep(.55,.95,d.x)*.7;}
vec4 shot(vec2 uv){
 vec3 ro=vec3(0.,.0,5.),rd=normalize(vec3(uv.x*.95,uv.y*.95-.065,-5.));float t=3.8;vec2 h;bool hit=false;
 for(int i=0;i<60;i++){h=map(ro+rd*t);if(h.x<.0015){hit=true;break;}t+=h.x*.9;if(t>6.4)break;}
 if(!hit)return vec4(0.);
 vec3 p=ro+rd*t,n=nrm(p),L=normalize(vec3(-.5,.8,.7)),v=-rd,rf=room(reflect(rd,n));
 float nl=max(dot(n,L),0.),sh=nl>.0?soft(p+n*.01,L):0.,dif=nl*sh,sky=.5+.5*n.y,nv=max(dot(n,v),0.),fr=pow(1.-nv,4.),ao=clamp(.35+map(p+n*.16).x*4.2,0.,1.),rim=pow(1.-nv,2.5)*smoothstep(-.1,.8,n.x);
 vec3 cy=vec3(.18,.86,1.),gold=vec3(1.,.66,.14),glow=mix(cy,gold,H),c;
 vec3 lit=vec3(1.,.97,.92)*dif*.78+mix(vec3(.17,.26,.40),vec3(.36,.45,.57),sky)*ao;
 vec3 shell=vec3(.79,.83,.875)*lit+rf*(.07+.55*fr)+vec3(.10,.62,1.)*rim*.6;
 if(h.y<1.5){vec3 q=hd(p);c=shell;
  float seam=abs(q.z+.10+.10*q.y);c*=1.-.45*smoothstep(.012,.003,seam);
  float vis=ell(q-vec3(0.,-.035,.13),vec3(.385,.385,.405));c*=mix(.55,1.,smoothstep(.0,.035,vis));}
 else if(h.y<2.5){vec3 q=hd(p);c=vec3(.008,.022,.05)+rf*(.10+.75*fr);
  vec2 g=vec2(abs(q.x-G)-.15,q.y+.01);
  float open=box(g,vec2(.060,mix(.094,.012,B)),.059*mix(1.,.18,B));
  float arc=max(abs(length(g+vec2(0.,.05))-.082)-.021,-g.y-.012);
  float eye=mix(open,arc,step(.5,J));
  c+=cy*.42*exp(-max(eye,0.)*20.);c=mix(c,mix(vec3(.90,1.,1.),vec3(.30,.90,1.),smoothstep(.06,-.09,q.y+.0)*.85),smoothstep(.010,-.010,eye));
  float m=box(q.xy-vec2(0.,-.205+J*q.x*q.x*4.),vec2(.050+.045*J,.009),.009);if(H>.5&&J<.5){float k=floor(q.x/.07+.5);m=abs(k)>1.?1.:length(q.xy-vec2(k*.07,-.205))-.012-.013*max(0.,sin(T*7.-k*1.3));}
  c=mix(c,mix(glow,vec3(1.),.25),smoothstep(.009,-.009,m)*.95);}
 else if(h.y<3.5){vec3 q=hd(p);float rr=length(q.yz-vec2(.02,0.)),ax=abs(q.x)-.455;c=shell*vec3(.80,.86,.93);
  c=mix(c,mix(glow,vec3(1.),.2),smoothstep(.013,.004,abs(ax+.005)));c+=glow*.45*exp(-abs(ax+.005)*40.);c=mix(c,glow,smoothstep(.02,.0,abs(rr-.055))*step(.02,ax));}
 else if(h.y<4.5){c=vec3(.045,.075,.12)*(lit+.25)+rf*(.12+.5*fr)+vec3(.1,.6,1.)*rim*.35;}
 else{vec3 b=p;b.y-=.012*Br;c=shell;float d=length(b.xy-vec2(0.,-.765)),pu=.85+.15*sin(T*(2.+5.*H));
  c*=1.-.4*smoothstep(.010,.002,abs(abs(b.x)-.50-.10*(b.y+.9)));
  c*=1.-.35*smoothstep(.010,.002,abs(d-.128));c=mix(c,vec3(.02,.05,.10)+rf*.15,smoothstep(.100,.092,d));c+=glow*pu*(.30+.4*H)*exp(-max(d-.06,0.)*11.);c=mix(c,mix(glow,vec3(1.),.45+.3*smoothstep(.05,.0,d)),smoothstep(.066,.054,d));}
 c=c/(1.+.22*c)*1.24;return vec4(clamp(pow(c,vec3(.94)),0.,1.),1.);}
void main(){vec4 s=vec4(0.);for(int i=0;i<2;i++)for(int j=0;j<2;j++){vec2 o=(vec2(float(i),float(j))-.5)*.5;s+=shot((gl_FragCoord.xy+o)/R*2.-1.);}gl_FragColor=s/4.;}`;

    /** Trả về hàm vẽ(size, trạng thái), hoặc null nếu máy không có WebGL */
    function painter(cv) {
        const g = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' }); if (!g) return null;
        const mk = (k, src) => { const s = g.createShader(k); g.shaderSource(s, src); g.compileShader(s); return s; }, pr = g.createProgram(); let u;
        g.attachShader(pr, mk(g.VERTEX_SHADER, VERT)); g.attachShader(pr, mk(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(pr);
        if (!g.getProgramParameter(pr, g.LINK_STATUS)) { if (!g.isContextLost()) console.warn('robot', g.getProgramInfoLog(pr), g.getShaderInfoLog(g.getAttachedShaders(pr)[1])); return null; }
        g.useProgram(pr); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.bindAttribLocation(pr, 0, 'a'); g.vertexAttribPointer(g.getAttribLocation(pr, 'a'), 2, g.FLOAT, false, 0, 0);
        u = Object.fromEntries(['R', 'T', 'H', 'B', 'J', 'G', 'Br', 'A'].map(n => [n, g.getUniformLocation(pr, n)]));
        return (n, s) => {
            const q = pose(s.time, s.heat, s.joy); g.viewport(0, 0, n, n); g.uniform1f(u.R, n); g.uniform1f(u.T, s.time % 628); g.uniform1f(u.H, s.heat); g.uniform1f(u.B, q.blink); g.uniform1f(u.J, q.joy); g.uniform1f(u.G, q.gaze); g.uniform1f(u.Br, q.breath); g.uniform3f(u.A, q.yaw, q.pitch, q.roll);
            g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.drawArrays(g.TRIANGLES, 0, 3);
        };
    }
    /** Hình phẳng cho máy không có WebGL */
    function flat(cv, n) {
        const g = cv.getContext('2d'); if (!g) return; g.setTransform(n / 100, 0, 0, n / 100, 0, 0); g.clearRect(0, 0, 100, 100);
        const el = (x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
        el(50, 104, 45, 24, '#dcebf7'); el(50, 72, 8, 14, '#0c2136'); el(26, 38, 5, 8, '#5a86ab'); el(74, 38, 5, 8, '#5a86ab'); el(50, 38, 24, 28, '#f2f8fd'); el(50, 41, 19, 19, '#04101f'); el(42, 40, 3.4, 5, '#8ff0ff'); el(58, 40, 3.4, 5, '#8ff0ff'); el(50, 90, 4.5, 4.5, '#8ff0ff');
    }
    function mount(cv, busy) {
        if (!cv) return null;
        const still = root.matchMedia?.('(prefers-reduced-motion: reduce)'), s = { time: 1, heat: 0, joy: 0, frames: 0 }; let paintGL = painter(cv), last = 0, seen = true, id = 0;
        const size = () => { const n = Math.round((cv.clientWidth || 40) * Math.min(3, root.devicePixelRatio || 1)); if (cv.width !== n || cv.height !== n) cv.width = cv.height = n; return n; };
        if (!paintGL) { const c2 = cv.cloneNode(); cv.replaceWith(c2); flat(c2, (c2.width = c2.height = 120)); return s; }
        s.paint = () => { if (paintGL) { paintGL(size(), s); s.frames++; } };
        function frame(now) {
            id = 0; if (document.hidden || !seen || still?.matches || !paintGL) return;
            id = requestAnimationFrame(frame); if (now - last < 31) return;   // 30 khung/giây là đủ mượt, đỡ tốn pin
            const dt = Math.min(.1, (now - last) / 1000); last = now;
            s.time += dt; s.heat += ((busy() ? 1 : 0) - s.heat) * Math.min(1, dt * 4); s.joy = Math.max(0, s.joy - dt / 1.5); s.paint();
        }
        const wake = () => { if (!id) { last = performance.now(); id = requestAnimationFrame(frame); } };
        s.paint(); wake();
        document.addEventListener('visibilitychange', wake); still?.addEventListener?.('change', () => { s.paint(); wake(); });
        cv.addEventListener('pointerdown', () => { s.joy = 1; wake(); });
        cv.addEventListener('webglcontextlost', e => { e.preventDefault(); paintGL = null; }); cv.addEventListener('webglcontextrestored', () => { paintGL = painter(cv); s.paint(); wake(); });   // iPhone thu hồi khi app nằm nền lâu
        if ('IntersectionObserver' in root) new IntersectionObserver(l => { seen = l[l.length - 1].isIntersecting; if (seen) wake(); }).observe(cv);
        return s;
    }
    const api = root.ThuKyRobot = { pose, painter, flat, mount, state: null };
    const start = () => { api.state = mount(document.getElementById('orion-bot'), () => !!document.getElementById('chat-send-btn')?.disabled); };
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})(typeof window !== 'undefined' ? window : globalThis);

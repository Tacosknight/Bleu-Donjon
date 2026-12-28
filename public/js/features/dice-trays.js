'use strict';

// Plateaux de lancer. Tout est calculé, sans image.
// Le décor fixe est peint une seule fois dans une texture ; à chaque image, il ne reste que les
// ombres, les lueurs, les runes et les flammes. Les mesures valent pour un cercle de lancer de rayon 5.
(() => {
  const PAINT = `
    in vec2 vUv; uniform sampler2D uRunes; out vec4 color;
    const float R=5.; const float TAU=6.2831853; const vec3 SUN=vec3(-.36,.44,.83);
    float wood(vec2 p){ float bend=noise(vec3(p*vec2(.7,1.7),3.))*1.6, rings=.5+.5*sin((p.y*7.+bend*5.)*2.2);
      return rings*.4+noise(vec3(p*vec2(3.,40.),5.))*.35+noise(vec3(p*vec2(1.2,9.),8.))*.35; }
    // Trait d'épaisseur constante le long d'une ligne de niveau.
    float level(float f, float at, float wide){ return smoothstep(wide,wide*.3,abs(f-at)/(length(vec2(dFdx(f),dFdy(f)))/length(vec2(dFdx(vUv.x),dFdy(vUv.y)))*1.414/(R*2.7)+.02)); }
    float arc(vec2 p, float r, float w){ return smoothstep(w,w*.35,abs(length(p)-r)); }
    float moon(vec2 p, float r, float k){ return smoothstep(.02,-.02,length(p)-r)*smoothstep(-.02,.02,length(p-vec2(k*r,0.))-r*.92); }`;
  const TRAYS = {
    // Octogone : huit planches à onglets autour d'un tapis.
    felt: { lamp: [1.06, 1, 0.9], paint: `
      vec2 oct(vec2 p, out float side){ float s=TAU/8.; side=floor(atan(p.y,p.x)/s+.5); float t=side*s; return vec2(p.x*sin(t)-p.y*cos(t),p.x*cos(t)+p.y*sin(t)); }
      void main(){ vec2 at=(vUv-.5)*R*2.7;
        float side, other; vec2 o=oct(at,side); float in0=R*1.07, out0=R*1.29, far=o.y, a=1.-smoothstep(out0-.03,out0+.02,far);
        float fibre=noise(vec3(at*26.,1.))*.5+noise(vec3(at.yx*vec2(60.,17.),4.))*.5, tuft=noise(vec3(at*1.1,9.))*.6+noise(vec3(at*3.4,2.))*.4;
        float lamp=1.12-.42*smoothstep(0.,R*1.2,length(at));
        vec3 felt=mix(vec3(.055,.21,.145),vec3(.10,.315,.215),tuft*.75+fibre*.35)*lamp;
        float line=smoothstep(.05,.02,abs(far-R*.965))*smoothstep(.25,.6,noise(vec3(at*4.,6.))+.12);
        felt=mix(felt,vec3(.62,.49,.23)*lamp,line*.75);
        felt*=(1.-.6*smoothstep(in0-.12,in0+.1,oct(at+vec2(-.2,.24),other).y))*(1.-.35*smoothstep(in0-.5,in0,far));
        float t=clamp((far-in0)/(out0-in0),0.,1.), grain=wood(vec2(o.x+mod(side+8.,8.)*5.3,far*1.6+mod(side+8.,8.)*2.1)), ang=side*TAU/8.;
        vec2 dir=vec2(cos(ang),sin(ang)); float tilt=(t-.5)*1.7; tilt=tilt*abs(tilt)*1.25;
        vec3 n=normalize(vec3(dir*tilt+(grain-.5)*.12,1.));
        vec3 plank=mix(vec3(.15,.075,.035),vec3(.46,.26,.125),grain)*(.38+.8*max(dot(n,SUN),0.))*mix(.45,1.,smoothstep(.0,.035,abs(abs(o.x)-far*tan(TAU/16.))));
        plank+=pow(max(dot(n,normalize(SUN+vec3(0.,-.25,.95))),0.),40.)*.34*vec3(1.,.86,.62);
        // Clous de laiton.
        vec2 nail=vec2(abs(o.x)-R*.27,far-mix(in0,out0,.5))/.085;
        if(length(nail)<1.) plank=vec3(.62,.44,.16)*(.45+.8*max(dot(normalize(vec3(nail.x*sin(ang)+nail.y*cos(ang),nail.y*sin(ang)-nail.x*cos(ang),1.1)),SUN),0.));
        plank*=mix(.45,1.,smoothstep(0.,.1,t))*mix(.5,1.,smoothstep(1.,.93,t));
        color=vec4(mix(felt,plank,smoothstep(in0-.01,in0+.01,far))*a,a); }` },
    // Dalle carrée aux coins ébréchés, runes au burin : elles s'allument avec la force du lancer.
    slab: { lamp: [0.98, 1, 1.05], runes: true, paint: `
      float height(vec2 at){ float square=max(abs(at.x),abs(at.y)), turnAt=fract(atan(at.x,at.y)/TAU+1.), band=(length(at)-R*.80)/(R*.19);
        float rune=band>0.&&band<1.?texture(uRunes,vec2(turnAt*2.,1.-band)).r:0.;
        float groove=arc(at,R*.78,.07)+arc(at,R*1.01,.07)+smoothstep(.07,.02,abs(square-R*1.11))+arc(at,R*.2,.05);
        return noise(vec3(at*1.4,1.))*.10+noise(vec3(at*6.,2.))*.05+noise(vec3(at.x*2.+at.y*2.,(at.x-at.y)*17.,5.))*.035-clamp(rune+groove,0.,1.)*.16; }
      void main(){ vec2 at=(vUv-.5)*R*2.7; float square=max(abs(at.x),abs(at.y));
        float chip=noise(vec3(at*1.7,8.))*.5+noise(vec3(at*5.,3.))*.18, corner=length(max(abs(at)-R*1.02,0.)), far=max(square,R*1.02+corner)+(chip-.34)*.30, out0=R*1.235, a=1.-smoothstep(out0-.03,out0+.02,far);
        float e=.03, h=height(at); vec3 n=normalize(vec3(h-height(at+vec2(e,0.)),h-height(at+vec2(0.,e)),e*1.5));
        // Biseau du bord.
        float edge=smoothstep(out0-.30,out0,far); vec2 dir=abs(at.x)>abs(at.y)?vec2(sign(at.x),0.):vec2(0.,sign(at.y)); n=normalize(n+vec3(dir*edge*.9,0.));
        float grain=noise(vec3(at*.8,1.))*.5+noise(vec3(at*4.,2.))*.3+noise(vec3(at*17.,7.))*.2;
        vec3 c=mix(vec3(.17,.20,.22),vec3(.36,.40,.42),grain);
        c=mix(c,vec3(.20,.27,.15),smoothstep(.55,.8,noise(vec3(at*.9,21.))*.7+edge*.25)*.55);
        c*=.30+.86*max(dot(n,SUN),0.);
        float cr=noise(vec3(at*.55,12.)+noise(vec3(at*2.2,3.))*.35); c*=1.-level(cr,.5,.05)*smoothstep(.5,.62,noise(vec3(at*.45,30.)))*.75;
        c*=1.-.25*smoothstep(R*.3,R*1.2,length(at));
        color=vec4(c*a,a); }` },
    // Parchemin assombri : les dés clairs s'y détachent, l'encre reste sépia.
    chart: { lamp: [1.05, 1, 0.92], paint: `
      float land(vec2 p){ return noise(vec3(p*.34,41.))*.62+noise(vec3(p*.95,17.))*.26+noise(vec3(p*2.9,5.))*.12; }
      void main(){ vec2 at=(vUv-.5)*R*2.7; vec2 half0=vec2(R*1.27,R*1.17);
        float torn=(noise(vec3(at*1.6,8.))-.5)*.34+(noise(vec3(at*7.,3.))-.5)*.13; vec2 d2=abs(at)-half0; float far=max(d2.x,d2.y)+torn, a=1.-smoothstep(-.03,.02,far);
        float blot=noise(vec3(at*.6,2.))*.6+noise(vec3(at*2.3,9.))*.4, fibre=noise(vec3(at*vec2(9.,40.),4.))*.5+noise(vec3(at*vec2(40.,9.),6.))*.5;
        vec3 c=mix(vec3(.42,.31,.18),vec3(.62,.49,.31),blot*.8+fibre*.25), ink=vec3(.20,.115,.055);
        float f=land(at), isLand=smoothstep(.505,.515,f);
        c=mix(c,c*vec3(.84,.94,.98),1.-isLand); c=mix(c,c*vec3(1.06,1.02,.88),isLand);
        // Côte, puis lignes d'eau de plus en plus pâles.
        float draw=level(f,.51,.055)*.85+level(f,.488,.03)*.4+level(f,.466,.025)*.26+level(f,.444,.02)*.16;
        // Montagnes : petits chevrons sur les terres hautes.
        vec2 cell=floor(at*1.5), g=fract(at*1.5)-.5; float high=smoothstep(.60,.64,land((cell+.5)/1.5)), peak=.22-abs(g.x)*.95;
        draw+=high*(smoothstep(.05,.02,abs(g.y-peak))*step(abs(g.x),.32)+step(0.,g.x)*step(g.x,.3)*step(g.y,peak)*step(-.08,g.y)*.35);
        // Quadrillage, route en pointillé et croix.
        vec2 q=abs(fract(at/2.5+.5)-.5)*2.5; draw+=(smoothstep(.022,.008,q.x)+smoothstep(.022,.008,q.y))*.22;
        float way=at.y-(-1.6+sin(at.x*.75+.6)*1.15); draw+=smoothstep(.07,.03,abs(way)*.8)*step(.42,fract(at.x*2.1))*step(-3.7,at.x)*step(at.x,2.9)*.8;
        vec2 x=at-vec2(3.05,-1.6+sin(3.05*.75+.6)*1.15); float red=smoothstep(.07,.03,min(abs(x.x-x.y),abs(x.x+x.y))*.7071)*step(max(abs(x.x),abs(x.y)),.27);
        // Rose des vents.
        vec2 w=at-vec2(-R*.80,R*.72); float wr=length(w), k=TAU/8., an=atan(w.y,w.x), m=mod(an+k*.5,k)-k*.5, long0=mod(floor(an/k+.5),2.)<.5?.88:.5; vec2 s=vec2(cos(abs(m)),sin(abs(m)))*wr;
        float point=step(s.y,(long0-s.x)*.24*smoothstep(0.,.18,s.x)); draw+=point*(m>0.?.95:.28)*step(wr,long0)+arc(w,.98,.035)*.7+arc(w,.60,.025)*.5;
        c=mix(c,ink,clamp(draw,0.,1.)*.62); c=mix(c,vec3(.46,.09,.05),red*.85);
        // Plis, bords brunis et roussis.
        vec2 fold=abs(at-vec2(at.x>0.?R*.45:-R*.45,0.)); c*=1.-.20*smoothstep(.06,.0,fold.x)-.18*smoothstep(.06,.0,fold.y); c+=.05*smoothstep(.12,.05,abs(fold.x-.09))+.05*smoothstep(.12,.05,abs(fold.y-.09));
        c*=1.-.55*smoothstep(-1.3,-.05,far); c=mix(c,vec3(.10,.055,.03),smoothstep(-.20,-.02,far)*.85);
        color=vec4(c*a,a); }` },
    // Planches calfatées, bordées d'un cordage.
    deck: { lamp: [1.03, 1, 0.96], paint: `
      void main(){ vec2 at=(vUv-.5)*R*2.7; float r=length(at), out0=R*1.27, a=1.-smoothstep(out0-.02,out0+.02,r);
        float wide=1.02, row=floor(at.y/wide), across=fract(at.y/wide), shift=hash(vec3(row,4.,1.))*7., span=5.4, piece=floor((at.x+shift)/span), along=fract((at.x+shift)/span), tone=hash(vec3(row,piece,7.));
        float grain=wood(vec2(at.x*.8+tone*31.,at.y*1.3+tone*17.));
        vec3 c=mix(vec3(.17,.115,.075),vec3(.44,.32,.21),grain*.8+tone*.22); c=mix(c,vec3(.36,.35,.32)*(.6+grain*.5),.28);
        float seam=min(min(across,1.-across)*wide,min(along,1.-along)*span); c*=mix(.16,1.,smoothstep(.015,.055,seam)); c*=1.-.25*smoothstep(.20,.04,min(across,1.-across)*wide); c+=.045*smoothstep(.10,.06,(1.-across)*wide)*smoothstep(.05,.06,(1.-across)*wide);
        // Chevilles aux deux bouts de chaque planche.
        vec2 peg=vec2(min(along,1.-along)*span-.24,abs(across-.5)*wide-.24)/.075; float pd=length(peg); if(pd<1.) c=mix(vec3(.10,.075,.055),vec3(.34,.27,.2),.5+.5*dot(peg,vec2(-.6,.7))*pd);
        c*=1.12-.36*smoothstep(R*.2,R*1.15,r);
        c=mix(c,c*vec3(.55,.62,.68),smoothstep(.56,.72,noise(vec3(at*.7,33.)))*.55);
        // Cordage : brins torsadés, arrondis.
        float mid=R*1.165, half1=R*.082, t=(r-mid)/half1; c*=1.-.5*smoothstep(-1.9,-1.,t)*step(t,-1.);
        if(abs(t)<1.){ float turnAt=atan(at.y,at.x)/TAU, strand=fract(turnAt*64.+t*.62), round0=sqrt(1.-t*t); vec2 dir=at/r; float lay=1.-abs(strand*2.-1.);
          vec3 n=normalize(vec3(dir*t*1.3+vec2(-dir.y,dir.x)*(strand-.5)*1.1,round0+.35)); float yarn=noise(vec3(turnAt*900.,t*9.+strand*14.,2.));
          c=mix(vec3(.36,.25,.13),vec3(.72,.57,.35),yarn*.6+lay*.4)*(.28+.85*max(dot(n,SUN),0.))*smoothstep(.0,.22,lay); }
        c*=mix(.4,1.,smoothstep(out0,out0-.08,r));
        color=vec4(c*a,a); }` },
    // Pierre de nuit, étoile gravée, cinq bougies. Les flammes sont ajoutées à chaque image.
    altar: { lamp: [1.12, 0.96, 0.78], flames: true, paint: `
      void main(){ vec2 at=(vUv-.5)*R*2.7; float r=length(at), outer=R*1.3, a=1.-smoothstep(outer-.04+.05*(noise(vec3(at*2.3,4.))-.5),outer+.02,r);
        float grain=noise(vec3(at*1.2,1.))*.5+noise(vec3(at*5.,2.))*.3+noise(vec3(at*19.,7.))*.2;
        vec3 c=mix(vec3(.10,.11,.15),vec3(.25,.26,.32),grain);
        float cr=noise(vec3(at*.62,12.)+noise(vec3(at*2.4,3.))*.3); c*=1.-level(cr,.5,.045)*smoothstep(.45,.6,noise(vec3(at*.5,30.)))*.55;
        float k=TAU/8., m=abs(mod(atan(at.y,at.x)+k*.5,k)-k*.5); vec2 st=vec2(cos(m),sin(m))*r/R;
        float carve=arc(at,R*1.01,.07)+arc(at,R*.80,.05)+arc(at,R*.30,.05)+smoothstep(.055,.02,abs(st.y-(.80-st.x)*.34)*R)*step(.30,r/R)*step(st.x,.80);
        for(int i=0;i<8;i++){ float t=float(i)*k+k*.5, ph=float(i)-3.5; vec2 d=at-vec2(cos(t),sin(t))*R*.91; carve+=ph<0.?moon(d,.17,.35+(ph+3.5)*.4):moon(d*vec2(-1.,1.),.17,.35+(3.5-ph)*.4); }
        carve=clamp(carve+moon(at,R*.15,.55),0.,1.);
        c=mix(c,vec3(.03,.03,.045),carve*.8);
        vec3 warm=vec3(0.), top=vec3(0.); float cover=0.;
        for(int i=0;i<5;i++){ float t=float(i)*1.2566371+1.8807963; vec2 d=at-vec2(cos(t),sin(t))*R*1.15; float dd=dot(d,d), w=.36+.045*noise(vec3(atan(d.y,d.x)*2.,float(i),2.));
          warm+=vec3(1.,.56,.22)*(2.3/(1.+dd*.32)+1.1*exp(-dd*1.1));
          c=mix(c,vec3(.52,.44,.34),smoothstep(.70+.25*noise(vec3(d*5.,float(i))),.4,length(d))*.75);
          float wax=smoothstep(w+.015,w-.015,length(d)); cover=max(cover,wax); top=mix(top,mix(vec3(.95,.80,.55),vec3(1.,.90,.62),smoothstep(w,.05,length(d)))*1.02,wax); }
        // Un reste de dorure au fond des gravures prend la lumière.
        vec3 lit=c*(vec3(.62,.74,1.05)*.62+warm*.95)+vec3(.95,.62,.24)*carve*smoothstep(.35,.7,noise(vec3(at*3.,17.)))*(.10+.13*warm.r);
        color=vec4(mix(lit,top,cover)*a,a); }` }
  };
  /** Ce qui bouge par-dessus le décor peint. */
  const LIVE = `
    in vec2 vAt; uniform float uRadius,uAlpha,uTime,uProgress,uFlames,uLit; uniform vec3 uGlowColor; uniform vec4 uDice[12]; uniform vec4 uLights[12]; uniform int uCount; uniform sampler2D uPlate, uRunes;
    out vec4 color;
    void main(){ vec2 at=vAt*5./uRadius; vec4 plate=texture(uPlate,at/13.5+.5); float shade=0.; vec3 glow=vec3(0.);
      for(int i=0;i<uCount;i++){ vec4 d=uDice[i];
        float high=max(d.z-d.w*.7,0.); vec2 off=vAt-d.xy-vec2(.32,-.38)*(high+.45);
        shade=max(shade,(1.-smoothstep(d.w*.35,d.w*(1.15+high*.22),length(off)))*.72/(1.+high*.22));
        glow+=uLights[i].rgb*uLights[i].a*exp(-dot(vAt-d.xy,vAt-d.xy)/(d.w*d.w*2.6))/(1.+high); }
      vec3 c=plate.rgb*(1.-shade); float a=plate.a;
      if(uLit>0.){ float turnAt=fract(atan(at.x,at.y)/6.2831853+1.), band=(length(at)-4.)/.95;
        if(band>0.&&band<1.) c+=uGlowColor*texture(uRunes,vec2(turnAt*2.,1.-band)).r*(1.-smoothstep(uProgress-.01,uProgress+.01,turnAt))*(.5+.14*sin(uTime*5.+turnAt*40.))*(1.-shade)*uLit; }
      if(uFlames>0.) for(int i=0;i<5;i++){ float t=float(i)*1.2566371+1.8807963, k=float(i), breath=.90+.07*sin(uTime*11.+k*2.)+.05*sin(uTime*17.3+k*5.);
        vec2 d=at-vec2(cos(t),sin(t))*5.75; c*=1.+(breath-.90)*.9*exp(-dot(d,d)*.22);
        vec2 f=(d-vec2(.02*sin(uTime*6.+k*3.),.30+.02*sin(uTime*9.+k)))/vec2(.14,.40*breath); f.x*=1.+.9*max(f.y,0.);
        float fire=smoothstep(1.,.25,length(f)), aura=exp(-dot(d-vec2(0.,.2),d-vec2(0.,.2))*3.2); c+=vec3(1.,.72,.28)*fire*1.1+vec3(1.,.5,.16)*aura*.5*breath; a=max(a,max(fire,aura*.5)); }
      color=vec4(c+glow*.35*plate.a,a)*uAlpha;
    }`;
  window.DICE_TRAYS = { none: null, ...TRAYS };
  window.diceTrayShaders = { paint: (tray, head, noise) => `${head}${noise}${PAINT}${TRAYS[tray].paint}`, live: head => `${head}${LIVE}` };
})();

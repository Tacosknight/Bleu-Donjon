'use strict';

// Matières de dés ajoutées aux pierres runiques de dice-gl.js : os, verre, métal, bois et nacre.
// Tout est calculé, sans image. Chaque matière a son programme, préparé à son premier emploi.
//
// `relief` : hauteur de la surface, qui penche la lumière. `body` : couleur finale dans `color`.
// Variables prêtes : p (point du dé), grain, mark.r (nombre), mark.g (son pourtour), worn (arêtes),
// cracks (échec critique), n, view, sun, l (lumière), gloss, rim, uGlow (lueur) et uDim (dé écarté).
(() => {
  const FINISHES = {
    bone: {
      look: { dark: '#a8926c', light: '#f3ead2', vein: '#6fe08a', rune: '#23170c', shine: 0.35, halo: 0.35 },
      relief: 'grain*.05-mark.r*.07-cracks*.12',
      body: `
        // Pores étirés, taches d'usage, arêtes polies, encre noire au fond des chiffres.
        float pores=smoothstep(.62,.9,noise(p*vec3(26.,26.,5.)))*.5+smoothstep(.7,.95,noise(p*vec3(9.,34.,34.)))*.3;
        float stain=smoothstep(.45,.85,noise(p*1.7)*.6+noise(p*5.)*.4), hair=smoothstep(.98,.998,ridge(p*1.15+4.+noise(p*3.)*.8));
        vec3 c=mix(uLight,uDark,stain*.55+pores*.35);
        c=mix(c,uDark*.55,hair*.7+cracks*.8);
        c=mix(c,uLight*1.08,worn*.5);
        c=mix(c,uDark*.95,mark.g*(1.-mark.r)*.25);
        c=c*(.42+.72*l+.2*l2)*uLamp+gloss*.35*uLamp+rim*vec3(.12,.10,.07);
        c=mix(c,uRune*(.6+l*.4),mark.r*.96);
        c+=uVein*rim*uGlow*.12;
        color=vec4(dimmed(c),1.);`
    },
    glass: {
      clear: true,
      look: { dark: '#10164a', light: '#3f58c0', vein: '#8fb4ff', rune: '#fff3cf', shine: 1, halo: 0.5 },
      relief: '-mark.r*.03-cracks*.12',
      body: `
        // La vue entre dans le dé, y traverse une nébuleuse et des étoiles, puis ressort.
        vec3 into=refract(-normalize(turn(vec4(-uTurn.xyz,uTurn.w),view)),normalize(mix(normalize(vNormal),normalize(vPos),worn*.6))*uFace,.75);
        vec3 sky=vec3(0.); float cloud=0.;
        for(int k=0;k<5;k++){
          vec3 q=vPos+into*(.12+float(k)*.24); if(dot(q,q)>1.1) break;
          cloud+=noise(q*2.6+uSeed*9.)*noise(q*5.3+3.)*.42;
          vec3 g=q*7.5+uSeed*31., cell=floor(g); float h0=hash(cell);
          float near=length(fract(g)-.5-(vec3(hash(cell+7.),hash(cell+13.),hash(cell+29.))-.5)*.6);
          sky+=mix(vec3(.75,.85,1.),vec3(1.,.86,.62),step(.93,h0))*step(.72,h0)*(smoothstep(.2,.0,near)*1.5+smoothstep(.42,.0,near)*.3)*(.65+.35*sin(uTime*(2.+h0*5.)+h0*60.))*(1.2-float(k)*.14);
        }
        vec3 deep=mix(uDark,uLight,cloud*1.3)+vec3(.5,.2,.62)*cloud*cloud*1.1;
        if(uFace<0.){ color=vec4(dimmed(deep*.34+sky*.3),.42); return; }
        float edge=pow(1.-max(dot(n,view),0.),2.);
        vec3 c=deep*(.55+.5*l)+sky*(1.-mark.g*.75);
        c*=1.-mark.g*(1.-mark.r)*.66;
        c+=vec3(.62,.78,1.)*(edge*.8+worn*.42)*(1.-mark.g*.8)*uLamp+min(gloss,.9)*.22*(1.-mark.g)*uLamp;
        c=mix(c,vec3(.7,.8,1.),cracks*.6*(1.-mark.g));
        c=mix(c,uRune*(1.02+max(uGlow-.9,0.)*.25),mark.r*(1.-uCrack*.35));
        float a=clamp(.56+edge*.3+mark.g*.5+worn*.3+dot(sky,vec3(.2)),0.,1.);
        color=vec4(dimmed(c)*a,a);`
    },
    forge: {
      look: { dark: '#1b1e22', light: '#5d646c', vein: '#ff4a14', rune: '#ffa04a', shine: 0.7, halo: 0.55 },
      relief: 'noise(p*4.2)*.085+noise(p*9.)*.02-mark.r*.09-cracks*.12',
      body: `
        // Acier martelé, bleui aux arêtes ; le nombre rougeoie comme au sortir du feu.
        float scale=smoothstep(.5,.8,noise(p*3.3+9.)), beat=.82+.18*noise(vec3(uTime*1.7,uSeed*9.,p.x));
        vec3 c=mix(uDark,uLight,smoothstep(.25,.8,grain)*.75);
        c=mix(c,uDark*.7,scale*.55);
        c=mix(c,vec3(.36,.40,.47),worn*.6);
        c+=vec3(.05,.09,.18)*worn*(1.-worn)*3.;
        c=c*(.30+.85*l+.2*l2)*uLamp+gloss*vec3(1.,.97,.92)*uLamp*.75+rim*vec3(.16,.2,.26);
        c*=(1.-mark.g*(1.-mark.r)*.62)*(1.-cracks*.8);
        float heat=(.72+min(uGlow,1.6)*.3)*beat*(1.-uCrack*.45);
        c+=uVein*mark.g*(1.-mark.r)*heat*.16+uVein*cracks*.5;
        c=mix(c,mix(uVein,uRune,smoothstep(.55,1.,mark.r))*(.78+heat*.4),mark.r);
        color=vec4(dimmed(c),1.);`
    },
    wood: {
      look: { dark: '#4a2f1a', light: '#a87a4a', vein: '#8fbf4a', rune: '#fbf0d2', shine: 0.15, halo: 0.12 },
      relief: 'rings*.022+grain*.03-mark.r*.10-cracks*.12',
      body: `
        // Cernes autour d'un axe, coups de gouge, mousse loin des chiffres.
        vec3 c=mix(uDark,uLight,rings*.55+smoothstep(.2,.85,grain)*.4);
        c=mix(c,uDark*.5,smoothstep(.72,.95,noise(p*vec3(5.,5.,34.)))*.5);
        c=mix(c,uLight*1.12,worn*.3);
        float moss=smoothstep(.50,.66,noise(p*2.3+5.)*.7+noise(p*9.)*.3+worn*.10)*(1.-smoothstep(.0,.35,mark.g));
        c=mix(c,mix(vec3(.13,.21,.05),vec3(.42,.55,.17),noise(p*24.)),moss*.92);
        c*=1.-mark.g*(1.-mark.r)*.62;
        c=c*(.36+.80*l+.2*l2)*uLamp+gloss*.18*(1.-moss)*uLamp+rim*vec3(.10,.11,.05);
        c*=1.-cracks*.8;
        c=mix(c,uRune*(.82+.16*l+max(uGlow-.9,0.)*.12)*(1.-uCrack*.25),mark.r);
        color=vec4(dimmed(c),1.);`
    },
    pearl: {
      look: { dark: '#b9a9c4', light: '#fbf4ee', vein: '#9fe3e6', rune: '#1b1838', shine: 1, halo: 0.25 },
      relief: 'noise(p*2.1)*.03-mark.r*.05-cracks*.12',
      body: `
        // Couches minces : la teinte tourne avec l'angle de vue et le relief.
        float film=dot(n,view)*2.1+noise(p*1.6+uSeed)*1.7+noise(p*4.4)*.45;
        vec3 sheen=.5+.5*cos(6.2831853*(film*.75+vec3(.0,.33,.62)));
        vec3 c=mix(uLight,uDark,smoothstep(.35,.85,noise(p*2.4+3.))*.35);
        c=mix(c,c*(.70+sheen*.52),.55);
        c=c*(.50+.52*l+.2*l2)*uLamp+min(gloss,1.)*.38*(1.-mark.g*.7)*uLamp+rim*sheen*.4;
        c=mix(c,uLight*.98,mark.g*(1.-mark.r)*.35);
        c=mix(c,uDark*.35,cracks*.7);
        c=mix(c,uRune*(.8+l*.3),mark.r*.97);
        color=vec4(dimmed(c),1.);`
    }
  };
  /** Fragment complet d'une matière. `noise` : fonctions de bruit partagées avec les pierres. */
  const fragment = ({ relief, body }, head, noise) => `${head}
    in vec3 vPos; in vec3 vNormal; in vec2 vCell; in float vEdge; in vec3 vWorld;
    uniform vec4 uTurn; uniform vec3 uEye, uDark, uLight, uVein, uRune, uLamp; uniform sampler2D uSigns;
    uniform float uShine, uGlow, uCrack, uDim, uTime, uSeed, uFace;
    out vec4 color;
    ${noise}
    vec3 turn(vec4 q, vec3 v){ vec3 t=2.*cross(q.xyz,v); return v+q.w*t+cross(q.xyz,t); }
    float ridge(vec3 p){ return 1.-abs(2.*noise(p)-1.); }
    vec3 dimmed(vec3 c){ return mix(c,vec3(dot(c,vec3(.3,.6,.1)))*.45,uDim); }
    void main(){
      vec3 p=vPos+uSeed*7.;
      float grain=noise(p*3.1)*.55+noise(p*8.3)*.3+noise(p*21.)*.15;
      float rings=.5+.5*sin((length(p.xy*vec2(1.,1.5)+noise(p*1.4)*.35)*9.+p.z*.8)*2.4);
      vec2 mark=texture(uSigns,vCell).rg;
      float worn=1.-smoothstep(.0,.13,vEdge+(noise(p*6.)-.5)*.09);
      float cracks=smoothstep(.9,.97,ridge(p*1.7+11.+noise(p*5.)*.5))*uCrack;
      vec3 n=normalize(mix(normalize(vNormal),normalize(vPos),worn*.75));
      float h=${relief};
      vec3 dx=dFdx(vPos),dy=dFdy(vPos),r1=cross(dy,n),r2=cross(n,dx);
      float det=dot(dx,r1); vec3 slope=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
      n=normalize(turn(uTurn,normalize(abs(det)*n-slope*.8)));
      vec3 view=normalize(uEye-vWorld), sun=normalize(vec3(-.45,.55,1.05));
      float l=max(dot(n,sun),0.), l2=max(dot(n,normalize(vec3(.8,-.6,.5))),0.);
      float gloss=pow(max(dot(n,normalize(sun+view)),0.),mix(18.,70.,uShine))*(.15+uShine*.9);
      float rim=pow(1.-max(dot(n,view),0.),3.);
      ${body}
    }`;
  window.DICE_FINISHES = FINISHES;
  window.diceFinishFragment = fragment;
})();

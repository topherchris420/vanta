// Between Two Ears · five sides, 400 pivoted strips of paper.
// Loads the ink readings and 48k stereo render of The Fifth String.
// g++ -O3 -std=c++17 -pthread film.cpp -o film
// ./film width height fps start_frame end_exclusive workers > pictures.rgb
#include <cmath>
#include <cstdio>
#include <cstring>
#include <cstdlib>
#include <cassert>
#include <algorithm>
#include <array>
#include <vector>
#include <fstream>
#include <thread>
#include <string>
using namespace std;
const double pi=M_PI, tau=pi*2, side=tau/5, radius=0.513/tan(pi/5);
double sq(double x){return x*x;}
double clip(double x){return min(1.,max(0.,x));}
double smooth(double a,double b,double x){x=clip((x-a)/(b-a));return x*x*(3-2*x);}
double mix(double a,double b,double x){return a+(b-a)*x;}
double bell(double x,double s){return exp(-.5*sq(x/s));}
double hash1(unsigned n){n^=n>>16;n*=0x7feb352d;n^=n>>15;n*=0x846ca68b;n^=n>>16;return n/4294967296.;}
struct V{
 double x,y,z;
 V operator + (V v)const{return {x+v.x,y+v.y,z+v.z};}
 V operator - (V v)const{return {x-v.x,y-v.y,z-v.z};}
 V operator * (double s)const{return {x*s,y*s,z*s};}
 double dot(V v)const{return x*v.x+y*v.y+z*v.z;}
 V cross(V v)const{return {y*v.z-z*v.y,z*v.x-x*v.z,x*v.y-y*v.x};}
 double norm()const{return sqrt(dot(*this));}
 V unit()const{return *this*(1./norm());}
};
const V Y={0,1,0}, X={1,0,0}, Z={0,0,1};
V radial(double a){return {sin(a),0,cos(a)};}
V across(double a){return {cos(a),0,-sin(a)};}
struct C{
 float r,g,b;
 C operator*(float k)const{return {r*k,g*k,b*k};}
 C operator+(C x)const{return {r+x.r,g+x.g,b+x.b};}
};
C operator*(double s,C col){return col*(float)s;}
const C amber={207,132,46}, straw={252,217,136}, black={20,22,29}, vermilion={229,37,13}, teal={32,94,103};
unsigned char channel8(float f){return f<=0?0:f>=255?255:(unsigned char)(f+.5f);}
struct Pix {unsigned char r,g,b,a;};
struct Texture{
 vector<Pix> tex;int w;
 void init(int n){w=n;tex.resize(n*n);}
 C read(float u,float v)const{
   float x=max(0.f,min(w-1.001f,u*w-.5f)), y=max(0.f,min(w-1.001f,v*w-.5f));
   int a=(int)x,b=(int)y;float dx=x-a,dy=y-b;
   const Pix*p=&tex[b*w+a];C c;
   #define B(k) c.k=((p[0].k*(1-dx)+p[1].k*dx)*(1-dy)+(p[w].k*(1-dx)+p[w+1].k*dx)*dy)
   B(r);B(g);B(b);
   #undef B
   return c;
 }
};
Texture plates[3][10];
float ink[5][80][80][2],heightAt[5][80],nrg[400],five[400],redAt[5][80];
int W,H;
using Buffer=vector<unsigned char>;
void init(){
 for(int i=0;i<5;i++){
   auto &p=plates[0][i];p.init(1440);
   assert(ifstream("recto"+to_string(i)+".rgba",ios::binary).read((char*)p.tex.data(),1440*1440*4));
   assert(ifstream("read"+to_string(i)+".f",ios::binary).read((char*)ink[i],sizeof(ink[i])));
   auto &rev=plates[0][i+5];rev.init(1440);
   for(int x=0;x<80;x++){
    double amount=0,moment=0,warm=0;
    for(int y=0;y<80;y++){
     double b=ink[i][x][y][0],r=ink[i][x][y][1];
     amount+=b+r;warm+=r;moment+=(b+r)*(.5-(y+.5)/80);
     double g=clip((r-.43)/.52),s=clip(1-abs(.39-r)/.36);
     C c={(float)(247-223*b+6*s-12*g),(float)(232-179*b-(1-b)*(35*s+174*g)-30*b*g),(float)(202-65*b-(1-b)*min(166.,r*387)-97*b*r)};
     double rand=sin(x*123.1+y*301.34);
     for(int v=0;v<18;v++) for(int u=0;u<18;u++){
      double A=(u+.5)/18, T=(v+.5)/18;
      if(!((x+y)%2))T=1-T;
      double weight=(T>A*.51&&T<A*.86)?.83+.12*rand:1.;
      weight+=.04*sin((v*1.1+u*.26)+rand*.3)+.011*rand;
      C t=c*weight;
      if(abs(A-.63-.32*rand)<.055&&T>.1&&T<.62+.26*rand)t=t*.8f+straw*.2f;
      rev.tex[(18*y+v)*1440+18*x+u]={channel8(t.r),channel8(t.g),channel8(t.b),255};
     }
    }
    heightAt[i][x]=moment/max(.0001,amount);
    redAt[i][x]=warm/max(.0001,amount);
   }
 }
 for(int j=1;j<3;j++)for(int i=0;i<10;i++){
   Texture &s=plates[j-1][i],&d=plates[j][i];d.init(s.w/2);
   for(int y=0;y<d.w;y++)for(int x=0;x<d.w;x++){
    Pix *q=&s.tex[2*y*s.w+x*2];
    #define AVG(k) (unsigned char)((q->k+q[1].k+q[s.w].k+q[s.w+1].k+2)/4)
    d.tex[y*d.w+x]={AVG(r),AVG(g),AVG(b),255};
    #undef AVG
   }
 }
 ifstream wave("proof.wav",ios::binary);wave.seekg(44);
 short pcm[24000];for(int j=0;j<400;j++){
  assert(wave.read((char*)pcm,sizeof(pcm)));
  double m=0,s=0;
  for(int k=0;k<24000;k+=2){m+=sq(pcm[k]+pcm[k+1]);s+=sq(pcm[k]-pcm[k+1]);}
  nrg[j]=clip(sqrt(m/12000.)/65534.*5.5);five[j]=clip(sqrt(s/12000.)/65534.*13.);
 }
}
// Camera score. Time, azimuth, height in view, lateral and vertical aim,
// elevation and roll. Interpolate position with continuous velocity.
struct Key{double t,a,h,x,y,e,r;};
Key keys[]={
 {0, -24,.445,.185,.197,.035,-6},
 {3.6,-9,.70,.145,.168,.064,-1.3},
 {7.9,2,1.16,.004,0,.022,0},
 {11.8,11,1.25,-.021,-.024,-.12,1.8},
 {15.1,14,.875,.045,-.152,-.085,2.8},
 {17.7,17,1.18,.05,-.015,.035,0},
 {20,36,1.57,0,.016,.175,0},
 {22.5,59,1.19,-.03,.016,.110,2},
 {25.6,72,.84,-.10,.065,.006,0},
 {28.4,78,.68,-.105,.011,-.11,-3},
 {32.3,65,.89,-.048,-.075,-.078,0},
 {35.6,69,1.19,0,0,.036,0},
 {38.1,83,1.32,.032,.025,.09,2},
 {40.5,117,1.35,-.02,.012,-.15,1},
 {43.4,138,1.15,-.016,.02,-.066,0},
 {47.7,145,.88,-.014,.01,.064,-1},
 {51,157,.443,.055,-.011,.085,-5},
 {54.2,163,.565,.125,.016,.097,-3},
 {57.75,159,1.23,0,0,.19,0},
 {60,181,1.67,0,.191,.485,0},
 {62.75,207,1.12,-.01,.037,.156,-2},
 {65,214,.792,-.017,.021,-.055,0},
 {68,216,.513,-.024,.012,-.02,0},
 {70.44,216,.473,.018,.031,.03,0},
 {72.3,221,.949,.04,.023,.015,2},
 {75,231,1.20,.01,-.012,-.15,0},
 {78,230,1.31,.03,.025,-.17,0},
 {80.2,254,1.44,0,0,.033,-1},
 {82.8,275,.993,-.06,-.013,.095,-3},
 {85.5,286,.87,-.012,.05,.01,0},
 {88.5,296,.635,.118,.089,-.048,1},
 {91,299,.436,.213,.176,.06,4},
 {94.4,289,1.15,0,0,.043,0},
 {96.4,296,1.43,0,.024,.225,0},
 {100,329,2.00,0,.31,.598,0}
};
double param(double t,int member){
 auto value=[&](int k){auto &u=keys[k];double z[]={u.t,u.a,u.h,u.x,u.y,u.e,u.r};return z[member];};
 int last=(int)size(keys)-1,n=0;
 while(n+1<last&&t>keys[n+1].t)n++;
 int l=max(0,n-1),r=min(last,n+2);
 double span=keys[n+1].t-keys[n].t,u=clip((t-keys[n].t)/span);
 double a=value(n),b=value(n+1);
 double s=(b-value(l))*span/(keys[n+1].t-keys[l].t);
 double f=(value(r)-a)*span/(keys[r].t-keys[n].t);
 return mix(a,b,u*u*(3-2*u))+u*(1-u)*((1-u)*s-u*f);
}
struct PV{float x,y,z,u,v;};
struct World {
 double t,az,angle,span,eyeY,fl,elev,roll;
 V eye,aim,F,R,U;
 vector<float> depth;
 Buffer pixels;
 int current;
 float sum,dif;
 World(double clock):t(clock),depth(W*H,0),pixels(W*H*3){
  current=min(4,int(clock/20));
  double z=clock*4;int k=min(399,int(z));
  sum=mix(nrg[k],nrg[min(k+1,399)],z-k);dif=mix(five[k],five[min(k+1,399)],z-k);
  az=param(t,1)*pi/180;span=param(t,2);elev=param(t,5);roll=param(t,6)*pi/180;
  // Follow the turn along the outside of the cabinet.
  angle=round(az/side)*side;
  double delta=az-angle;
  double a=radius/cos(.58*tanh(delta/.58)), distance=span*1.54;
  V u=radial(az),v=across(az);
  double b=smooth(.11,.625,abs(delta));
  double center=mix(radius,a,b);
  V target=u*center+v*(param(t,3)-radius*sin(delta)*(1-b))+Y*param(t,4);
  double move=smooth(95.6,100,t);
  target=target*(1-.55*move);
  eye=target+(u*cos(elev)+Y*sin(elev))*(distance+.55*center*move);
  aim=target;F=(aim-eye).unit();R=F.cross(Y).unit();U=R.cross(F).unit();
  R=R*cos(roll)+U*sin(roll);U=R.cross(F).unit();
  fl=H*1.54;
 }
 PV project(V w,double s=0,double k=0) const {
  auto a=w-eye;
  double z=1./max(.005,F.dot(a));
  return {(float)(W*.5+R.dot(a)*fl*z),(float)(H*.5-U.dot(a)*fl*z),(float)z,(float)(s*z),(float)(k*z)};
 }
 void backdrop(){
  // A pool of indigo and burnt orange on a black cyclorama.
  for(int y=0;y<H;y++){
   float v=(float)y/H-.49f;
   for(int x=0;x<W;x++){
    float u=((float)x/W-.5f)*W/H;
    const float vv=1.0f/(1+4.2f*(v*v+u*u));
    const float cold=1.f/(1+15.f*((v+.15f)*(v+.15f)+(u+.56f)*(u+.56f)));
    const float hot=1.f/(1+10.f*((v-.15f)*(v-.15f)+(u-.52f)*(u-.52f)));
    const float blend=.35f+.5f*vv;
    C c={(3+hot*28+cold*9)*blend,(5+cold*23+hot*13)*blend,(10+cold*45+hot*8)*blend};
    int p=(y*W+x)*3;
    pixels[p]=channel8(c.r);pixels[p+1]=channel8(c.g);pixels[p+2]=channel8(c.b);
   }
  }
 }
 // A perspective-correct quadrilateral. Rasterize the span between the two edges.
 void poly(V a,V b,V c,V d,C light,int tex=-1,double u0=0,double u1=1,double v0=0,double v1=1){
  PV p[4]={project(a,u0,v0),project(b,u1,v0),project(c,u1,v1),project(d,u0,v1)};
  float x0=p[0].x,x1=x0,y0=p[0].y,y1=y0;
  for(int k=1;k<4;k++){x0=min(x0,p[k].x);x1=max(x1,p[k].x);y0=min(y0,p[k].y);y1=max(y1,p[k].y);}
  if(x0>W||x1<0||y0>H||y1<0)return;
  int ymin=max(0,(int)ceil(y0-.5f)), ymax=min(H,(int)ceil(y1-.5f));
  float size=1.f/(v1-v0)*(abs(p[0].y-p[3].y)+abs(p[1].y-p[2].y))*.5f;
  Texture *image=tex<0?nullptr:&plates[size<440?2:size<900?1:0][tex];
  for(int y=ymin;y<ymax;y++){
   PV q[4];int n=0;float yb=y+.5f;
   for(int k=0;k<4;k++){
    auto l=p[k],r=p[(k+1)%4];
    if((l.y>yb)==(r.y>yb))continue;
    float f=(yb-l.y)/(r.y-l.y);
    q[n++]={l.x+(r.x-l.x)*f,yb,l.z+(r.z-l.z)*f,l.u+(r.u-l.u)*f,l.v+(r.v-l.v)*f};
   }
   if(n!=2)continue;
   PV l=q[0],r=q[1];if(l.x>r.x)swap(l,r);
   int lf=max(0,(int)ceil(l.x-.5f)),rt=min(W,(int)ceil(r.x-.5f));
   if(lf>=rt)continue;
   float st=1/(r.x-l.x);
   for(int x=lf;x<rt;x++){
    int i=y*W+x;float f=(x+.5f-l.x)*st;
    float z=l.z+(r.z-l.z)*f;
    if(depth[i]>=z)continue;depth[i]=z;
    C result=light;
    if(image){
      float s=1/z;
      float u=(l.u+f*(r.u-l.u))*s,v=(l.v+f*(r.v-l.v))*s;
      C k=image->read(u,v);
      float border=min(v,1-v);
      float shade=.86f+.14f*min(1.f,border*30);
      float phase=u*80;
      float w=abs(phase-int(phase)-.5f);
      float bevel=max(0.f,w-.428f)*13.88f;
      shade*=1.016f-.19f*bevel;
      result={k.r*light.r*shade+bevel*8,k.g*light.g*shade+bevel*5,k.b*light.b*shade+bevel*2};
    }
    i*=3;
    pixels[i]=channel8(result.r);pixels[i+1]=channel8(result.g);pixels[i+2]=channel8(result.b);
   }
  }
 }
 void band(V a,V b,double width,C color){
   V s=(b-a).cross(eye-(a+b)*.5);
   double n=s.norm();if(n<1e-11)return;
   s=s*(width*.5/n);
   poly(a-s,a+s,b+s,b-s,color);
 }
 void rod(V a,V b,double w,C c){
  auto s=(b-a).cross(eye-(b+a)*.5).unit();
  V f=(eye-(a+b)*.5).unit();
  band(a,b,w,c*.48f);
  band(a+f*(w*.18),b+f*(w*.18),w*.78,c*.76f);
  V k=f*(w*.39)+s*(w*.14);
  band(a+k,b+k,w*.28,c*1.18f+C{15,12,9});
 }
 void ball(V center,double size,C color){
   auto p=project(center);if(p.z>=100)return;
   float r=size*fl*p.z;
   for(int j=max(0,int(p.y-r));j<=min(H-1,int(p.y+r));j++)for(int i=max(0,int(p.x-r));i<=min(W-1,int(p.x+r));i++){
    float x=(i+.5f-p.x)/r,y=(j+.5f-p.y)/r,a=1-x*x-y*y;
    if(a<=0)continue;float h=sqrtf(a),z=p.z*(1+p.z*h*size);
    int k=j*W+i;if(depth[k]>=z)continue;depth[k]=z;
    float d=max(0.f,(-x*.4f-y*.58f+h*.709f));
    float shine=max(0.f,1-((x+.207f)*(x+.207f)+(y+.36f)*(y+.36f))*12);
    C c=color*(.31f+.84f*d)+C{242,233,206}*(shine*shine*.76f);
    pixels[3*k]=channel8(c.r);pixels[3*k+1]=channel8(c.g);pixels[3*k+2]=channel8(c.b);
   }
 }
 void page(int i){
   double a=i*side;
   V u=across(a),w=radial(a),origin=w*radius;
   V dir=(eye-origin).unit();
   bool front=w.dot(dir)>-.025;
   double moment=t-20*i;
   // The opening follows the passage when all centre onsets are withheld.
   double open=smooth(67.84,68.84,t)*(1-smooth(70.28,70.82,t));
   // Brass rails, inked edges, whiskers on the pivots.
   for(int j:{-1,1}){
    V p=origin+Y*(.514*j);
    rod(p-u*.513,p+u*.513,.018,black);
    rod(p-u*.513+w*.008,p+u*.513+w*.008,.0038,amber);
    rod(p-u*.513+Y*(.013*j),p+u*.513+Y*(.013*j),.004,straw*.74f);
    for(int k=-1;k<=1;k+=2){
     V tip=p+u*(.506*k);
     ball(tip,.0125,amber);ball(tip+w*.010,.004,black);
    }
   }
   V rail=origin-u*.513;
   rod(rail-Y*.54,rail+Y*.54,.016,black*1.6f);
   rod(rail-Y*.541+w*.008,rail+Y*.542+w*.008,.0036,amber);
   rod(rail+Y*.522,Y*1.30,.0028,amber*.86f);
   rod(rail+Y*.542,rail+Y*4,.00175,amber*.54f);
   rod(rail-Y*.510,Y*(-.67),.0021,amber);
   ball(rail+Y*.544,.008,vermilion);ball(rail-Y*.544,.008,vermilion);
   // Tiny registration ticks in groups of sixteen.
   for(int n=0;n<5;n++){
    V top=origin+u*((n+.5)/5.-.5)+Y*.533;
    band(top-u*.056,top+u*.056,.0035, n%2?amber:vermilion);
    for(int h=0;h<=i;h++)ball(top+u*((h-i*.5)*.012)+Y*.006,.0037,straw);
   }
   for(int x=0;x<80;x++){
    const int k=i*80+x;
    double xx=(x+.5)/80.-.5;
    V center=origin+u*xx;
    double delta=moment-.25*x;
    double rise=.78+.55*five[k];
    double progress=smooth(-.15,rise,delta);
    double next=max(0.,delta-rise);
    double angle=pi*progress+(delta>rise?.154*sin(next*10)*exp(-3.7*next):0.);
    // The paper catches and springs away from the advancing bridge.
    double cover=bell(delta-.27,.7);
    double bend=(.006+.024*nrg[k])*(.4+sum)*cover;
    angle+=.105*bell(delta-.18,.53)*sin(6*delta);
    if(i==3){
     double now=open*smooth(.48,.255,abs(xx));
     angle=mix(angle,pi*.5+atan2(-xx,max(.1,(eye-origin).norm()))+.026*sin(t*8+x*.79),now);
     bend*=1-now;
    }
    double yaw=a+angle;
    V f=radial(yaw), v=across(yaw);
    // The closed shutters meet. Their dark bevel is painted into the fibres.
    // A hairline overlap prevents light leaks at subpixel width.
    double sx=.006258;
    double dot=f.dot((eye-center).unit());
    bool back=dot<0;V normal=back?f*(-1):f;
    double direct=abs(dot);
    V key=(radial(az-.57)+Y*.54).unit();
    double sideLight=max(0.,normal.dot(key));
    double glow=front?.39+.36*sideLight+.355*direct:.245+.13*direct;
    double change=1.-.145*abs(xx)+.028*(hash1(9340+k)-.5);
    double occlusion=(1-.25*bell(delta-1.24,.37));
    double level=glow*occlusion*change;
    C light={(float)(1.032*level),(float)(.996*level),(float)(level*.967+.027)};
    double s=x/80.,e=(x+1)/80.;
    if(back)swap(s,e);
    int slices=bend>.0001?6:1;
    V p=center+Y*.502;
    for(int j=0;j<slices;j++){
      double q=(j+1.)/slices;
      V to=center+Y*(.502-1.004*q)+w*(bend*sin(pi*q));
      V l=p-v*sx,r=p+v*sx,b=to-v*sx,d=to+v*sx;
      if(slices==1)poly(l,r,d,b,light,i+5*back,s,e);
      else poly(l,r,d,b,light,i+5*back,s,e,q-1./slices,q);
      if(cover>.23)band(l,b,.0007,amber*(float)(.62+direct*.48));
      p=to;
    }
    for(int q:{1,-1}){
      V p=center+Y*(q*.503);
      band(p,p+Y*(q*.012),.0015,amber);
      if(x%4==0||front)ball(p,.00183,x%16?amber:vermilion);
    }
   }
   // A taut filament anchored at two points. Its height follows the first
   // moment of the ink recovered from the played WAV. It passes over the cut.
   double x=clip(moment/20.),loc=x*79;
   int a0=min(79,int(loc+.5));
   double hand=0;
   for(int m=-5;m<=5;m++)hand+=heightAt[i][clamp(a0+m,0,79)]*bell(m-(loc-a0),1.45);
   hand=clip(.5+hand*.40)-.5;
   const double high[]={-.195,.046,.173,.115,-.134},low[]={.073,-.162,-.244,-.055,.212};
   double tension=smooth(-1.44,.16,moment)*(1-smooth(19.84,21.44,moment));
   // Draw the thread back onto the bottom rail between readings.
   auto hung=[&](V p){return p*tension+(origin+Y*(-.515)+w*.014+u*((p-origin).dot(u)))*(1-tension);};
   V pin=hung(origin+u*(x-.5)+w*(.052+.066*dif)+Y*hand);
   V A=origin-u*.513+w*.026+Y*low[i],B=origin+u*.513+w*.026+Y*high[i];
   for(int m=0;m<2;m++){
     if(tension<=.0001)continue;
     V a=hung(m?A:B);
     V attachment=a-w*(.013+.012*tension);
     rod(attachment,a,.004,amber);
     ball(a,.007,amber);ball(a+w*.005,.0037,black);

     V prev=a;
     for(int j=1;j<=31;j++){
       double s=j/31.;
       V end=a*(1-s)+pin*s+Y*(sin(pi*s)*tension*(-.027+.009*sin(32*t+j*.058)*dif));
       band(prev,end,.0044,C{31,16,19});
       band(prev+w*.0011,end+w*.0011,.0032,C{251,48,12});
       band(prev+w*.002+Y*.0012,end+w*.002+Y*.0012,.00085,straw);
       prev=end;
     }
   }
   if(tension>.0001){
    double size=sqrt(tension);
    ball(pin,.0135*size,black);ball(pin+w*(.005*size),.0118*size,amber);ball(pin+w*(.012*size),.0087*size,vermilion);
   }
 }
 void spindle(){
   rod(Y*(-.82),Y*3,.026,black);
   for(int sign:{1,-1}){
     V p=Y*(sign==1?1.3:-.67);
     ball(p,.047,amber);ball(p+Y*(.035*sign),.029,vermilion);
     for(int n=0;n<5;n++){
      V v=radial(n*side)*.65+Y*(sign*.508);
      rod(v,p,.0021,amber*.72f);
     }
   }
   for(int n=0;n<5;n++){
    double angle=n*side+t*.16;
    V d=radial(angle)*.237;
    V p=Y*(-.595)+d;
    for(int j=1;j<=38;j++){
     double z=j/38.;
     V q=d+Y*((z-.5)*1.19)+across(angle)*(sin(3*pi*z)*sin(19*t+n*1.28)*(.001+.021*dif));
     rod(p,q,n==4?.006:.0034,n==4?vermilion:straw);
     p=q;
    }
    ball(d+Y*(.29*sin(1.21*t+n*1.11)),.014,amber);
   }
   for(int ring:{-1,1}){
    V p=Y*(ring*.598);
    for(int j=0;j<100;j++)rod(p+radial(tau*j/100)*.31,p+radial(tau*(j+1)/100)*.31,.014,amber);
   }
 }
 Buffer go(){
  backdrop();
  spindle();for(int i=0;i<5;i++)page(i);
  return move(pixels);
 }
};
int main(int argc,char**v){
 if(argc<7)return 1;
 W=atoi(v[1]);H=atoi(v[2]); int fps=atoi(v[3]),a=atoi(v[4]),b=atoi(v[5]),nw=clamp(atoi(v[6]),1,12);
 init();
 for(int frame=a;frame<b;frame+=nw){
  int m=min(b-frame,nw);
  vector<Buffer> bfr(m);vector<thread> jobs;
  for(int k=0;k<m;k++)jobs.emplace_back([&,k](){bfr[k]=World((frame+k+.5)/fps).go();});
  for(auto &job:jobs)job.join();
  for(auto &f:bfr){ if(fwrite(f.data(),1,f.size(),stdout)!=f.size())return 2; }
  if(frame%(fps*5)==0)fprintf(stderr,"frame %d / %d\n",frame,b);
 }
 return 0;
}

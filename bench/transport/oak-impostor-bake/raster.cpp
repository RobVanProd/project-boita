#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

struct Vec { float x=0,y=0,z=0; };
struct Vertex { Vec p,n; float u,v; Vec color; };
struct Point { float x,y,z; };
struct Hit { float z=-1e30f; Vec n,color; };
using Bytes=std::vector<uint8_t>;
Vec operator+(Vec a, Vec b){return {a.x+b.x,a.y+b.y,a.z+b.z};}
Vec operator-(Vec a, Vec b){return {a.x-b.x,a.y-b.y,a.z-b.z};}
Vec operator*(Vec a, float b){return {a.x*b,a.y*b,a.z*b};}
float dot(Vec a,Vec b){return a.x*b.x+a.y*b.y+a.z*b.z;}
Vec cross(Vec a,Vec b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
Vec unit(Vec a){return a*(1/std::max(1e-12f,std::sqrt(dot(a,a))));}
template<class T> std::vector<T> readData(std::string filename){
  std::ifstream f(filename,std::ios::binary|std::ios::ate);
  if(!f || f.tellg()%sizeof(T))throw std::runtime_error("Invalid input "+filename);
  size_t bytes=f.tellg();f.seekg(0);std::vector<T> a(bytes/sizeof(T));f.read((char*)a.data(),bytes);
  if(!f)throw std::runtime_error("Truncated input "+filename);return a;
}
float linear(float s){return s<=.04045f?s/12.92f:std::pow((s+.055f)/1.055f,2.4f);}
float srgb(float l){return l<=.0031308f?l*12.92f:1.055f*std::pow(l,1/2.4f)-.055f;}
uint8_t byte(float a){return static_cast<uint8_t>(std::lround(std::clamp(a,0.f,1.f)*255));}
struct AtlasTex {
  int width,height; std::vector<std::array<float,4>> rgba;
  AtlasTex(const Bytes &raw,int w,int h):width(w),height(h),rgba(w*h){
    if(raw.size()!=rgba.size()*4)throw std::runtime_error("Bad texture");
    for(size_t i=0;i<rgba.size();++i){
      for(int c=0;c<3;++c)rgba[i][c]=linear(raw[4*i+c]/255.f);
      rgba[i][3]=raw[4*i+3]/255.f;
    }
  }
  std::array<float,4> sample(float u,float v)const{
    // The ordinary Three DataTexture is avoided here. Production's image is
    // top-down with flipped source UV and repeated texture edges.
    float fx=(u-std::floor(u))*width-.5f, fy=(1-v-std::floor(1-v))*height-.5f;
    int x=static_cast<int>(std::floor(fx)),y=static_cast<int>(std::floor(fy));
    fx-=x;fy-=y;std::array<float,4> s={};
    for(int j=0;j<2;++j)for(int i=0;i<2;++i){
      const auto &p=rgba[((y+j+height)%height)*width+(x+i+width)%width];float w=(i?fx:1-fx)*(j?fy:1-fy);
      for(int c=0;c<4;++c)s[c]+=w*p[c];
    }return s;
  }
};
struct Frame{Vec n,u,v;};
int main(int argc,char**argv){
  if(argc!=11){std::cerr<<"vertices indices rgba width height frames constants output tile supersampling\n";return 1;}
  static_assert(sizeof(Vertex)==44);
  const auto vertices=readData<Vertex>(argv[1]);const auto indices=readData<uint32_t>(argv[2]);
  AtlasTex tex(readData<uint8_t>(argv[3]),std::stoi(argv[4]),std::stoi(argv[5]));
  const auto frames=readData<Frame>(argv[6]);const auto config=readData<float>(argv[7]);
  if(config.size()!=5)throw std::runtime_error("Bad centre / extents");
  const std::string stem=argv[8];const int tile=std::stoi(argv[9]),samples=std::stoi(argv[10]),side=tile*samples;
  std::ofstream colors(stem+"-color.tiles",std::ios::binary),geometries(stem+"-geometry.tiles",std::ios::binary);
  Vec origin{config[0],config[1],config[2]};float extent=config[3],depthExtent=config[4];
  std::vector<Point> projected(vertices.size());std::vector<Hit> depth(side*side);
  Bytes color(tile*tile*4),geom(tile*tile*4);
  for(const Frame &f:frames){
    std::fill(depth.begin(),depth.end(),Hit{});
    for(size_t i=0;i<vertices.size();++i){
      Vec p=vertices[i].p-origin;
      projected[i]={side*(.5f+dot(p,f.u)/(2*extent)),side*(.5f-dot(p,f.v)/(2*extent)),dot(p,f.n)};
    }
    for(size_t i=0;i<indices.size();i+=3){
      auto ia=indices[i],ib=indices[i+1],ic=indices[i+2];const auto &a=projected[ia], &b=projected[ib], &c=projected[ic];
      const auto &va=vertices[ia], &vb=vertices[ib], &vc=vertices[ic];
      float ex=b.x-a.x,ey=b.y-a.y,fx=c.x-a.x,fy=c.y-a.y,det=ex*fy-ey*fx;if(std::abs(det)<1e-9f)continue;
      int xmin=std::max(0,(int)std::ceil(std::min({a.x,b.x,c.x})-.5f)),xmax=std::min(side-1,(int)std::floor(std::max({a.x,b.x,c.x})-.5f));
      int ymin=std::max(0,(int)std::ceil(std::min({a.y,b.y,c.y})-.5f)),ymax=std::min(side-1,(int)std::floor(std::max({a.y,b.y,c.y})-.5f));
      float facing=dot(cross(vb.p-va.p,vc.p-va.p),f.n)>=0?1.f:-1.f;
      for(int y=ymin;y<=ymax;++y)for(int x=xmin;x<=xmax;++x){
        float dx=x+.5f-a.x,dy=y+.5f-a.y,wb=(dx*fy-dy*fx)/det,wc=(dy*ex-dx*ey)/det,wa=1-wb-wc;
        if(std::min({wa,wb,wc})<0)continue;
        float z=wa*a.z+wb*b.z+wc*c.z;auto &hit=depth[y*side+x];if(z<=hit.z)continue;
        auto s=tex.sample(wa*va.u+wb*vb.u+wc*vc.u,wa*va.v+wb*vb.v+wc*vc.v);if(s[3]<.28f)continue;
        Vec tone=va.color*wa+vb.color*wb+vc.color*wc;
        hit={z,unit(va.n*wa+vb.n*wb+vc.n*wc)*facing,{s[0]*tone.x,s[1]*tone.y,s[2]*tone.z}};
      }
    }
    std::fill(color.begin(),color.end(),0);std::fill(geom.begin(),geom.end(),0);
    for(int y=0;y<tile;++y)for(int x=0;x<tile;++x){
      int cnt=0;Vec rgb{};const Hit *best=nullptr;float distance=1e30f;
      for(int j=0;j<samples;++j)for(int i=0;i<samples;++i){
        const Hit &h=depth[(y*samples+j)*side+x*samples+i];if(h.z<-1e25f)continue;
        ++cnt;rgb=rgb+h.color;float dx=i+.5f-samples*.5f,dy=j+.5f-samples*.5f,d2=dx*dx+dy*dy;
        if(d2<distance||(d2==distance&&h.z>best->z)){best=&h;distance=d2;}
      }
      if(!cnt)continue;
      int k=4*(y*tile+x);color[k]=byte(srgb(rgb.x/cnt));color[k+1]=byte(srgb(rgb.y/cnt));color[k+2]=byte(srgb(rgb.z/cnt));color[k+3]=byte(float(cnt)/(samples*samples));
      Vec n=best->n;float denom=std::max(1e-10f,std::abs(n.x)+std::abs(n.y)+std::abs(n.z));n=n*(1/denom);
      float ox=n.x,oy=n.y;if(n.z<0){ox=(1-std::abs(n.y))*(n.x<0?-1.f:1.f);oy=(1-std::abs(n.x))*(n.y<0?-1.f:1.f);}
      geom[k]=byte(ox*.5f+.5f);geom[k+1]=byte(oy*.5f+.5f);
      int d=std::lround(std::clamp(best->z/(2*depthExtent)+.5f,0.f,1.f)*65535);
      geom[k+2]=static_cast<uint8_t>(d>>8);geom[k+3]=static_cast<uint8_t>(d&255);
    }
    colors.write((char*)color.data(),color.size());geometries.write((char*)geom.data(),geom.size());
  }
  if(!colors||!geometries)throw std::runtime_error("Failed to write tiles");
}

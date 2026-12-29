/* Optional Win32 optical pass. The unmodified release path never links this file.
   All sampling units use the same normalized UV and clock as the WebGL player. */
#include "win32_min.h"
#pragma code_seg(".lens")
#pragma const_seg(".optics")
#include "effects.h"
IMP void APIENTRY glBindTexture(GLenum,GLuint);
IMP void APIENTRY glTexParameteri(GLenum,GLenum,int);
IMP void APIENTRY glPixelStorei(GLenum,int);
IMP void APIENTRY glTexImage2D(GLenum,int,int,int,int,int,GLenum,GLenum,const void*);
IMP void APIENTRY glCopyTexImage2D(GLenum,int,GLenum,int,int,int,int,int);
IMP void APIENTRY glViewport(int,int,int,int);
IMP void APIENTRY glClear(GLenum);

#define PROC(R,N,...) ((R(APIENTRY *)(__VA_ARGS__))wglGetProcAddress(#N))
#define TEXTURE 0x0de1
#define RGB 0x1907
#define BGRA 0x80e1
#define UBYTE 0x1401
#define PARAM(K,V) glTexParameteri(TEXTURE,K,V)
#define USE(N) PROC(void,glUseProgram,GLuint)(N)
#define LOC(N) PROC(int,glGetUniformLocation,GLuint,const char*)(program,N)
#define SET(N,...) PROC(void,glUniform4f,int,float,float,float,float)(LOC(N),__VA_ARGS__)
#define UNIT(N) PROC(void,glActiveTexture,GLenum)(0x84c0+(N))
static GLuint program;
unsigned fxTime;

#ifdef HISTORY
static int saveOld;
static float sat(float x){return x<0?0:x>1?1:x;}
#define clamp(X,A,B) sat(X)
#define step(A,X) ((X)>=(A))
#define mix(A,B,X) ((A)+((B)-(A))*(X))
static float smoothstep(float a,float b,float t){
    float x=sat((t-a)/(b-a));
    return x*x*(3-2*x);
}
static float cosine(float x){
    __asm {
        fld x
        fcos
        fstp x
    }
    return x;
}
int WINAPI fxPast(unsigned ms){
    saveOld=1;
    int delay=(int)(HISTORY+.5f);
    return ms>(unsigned)delay ? ms-delay : 0;
}
#endif

void WINAPI fxInit(HDC dc,int unused){
    GLuint f=PROC(GLuint,glCreateShader,GLenum)(0x8b30);
    const char *src=opticalSource;
    PROC(void,glShaderSource,GLuint,int,const char**,int*)(f,1,&src,0);
    PROC(void,glCompileShader,GLuint)(f);
    program=PROC(GLuint,glCreateProgram,void)();
    PROC(void,glAttachShader,GLuint,GLuint)(program,f);
    PROC(void,glLinkProgram,GLuint)(program);
#ifdef OPTICS_CHECK
    checkProgram(program,f);
#endif
    USE(program);
#ifdef HISTORY
    PROC(void,glUniform1i,int,int)(LOC("H"),1);
    /* Texture object 0 is shared between units. Use a separate name for H. */
    UNIT(1);
    glBindTexture(TEXTURE,1);
    PARAM(0x2801,0x2601);
    UNIT(0);
#endif
    PARAM(0x2802,0x812f);
    PARAM(0x2803,0x812f);
#ifdef MIPS
    PARAM(0x8191,1);
    PARAM(0x2801,0x2703);
#else
    PARAM(0x2801,0x2601);
#endif
}

#define x 0
#define y 0
#define w 1920
#define h 1080
int WINAPI fxPost(HDC dc,unsigned ms){
    fxTime=ms;
#ifdef HISTORY
    if(saveOld) UNIT(1);
#endif
    glCopyTexImage2D(TEXTURE,0,RGB,x,y,w,h,0);
#ifdef HISTORY
    if(saveOld){
        saveOld=0;
        UNIT(0);
        return 1;
    }
#endif
    USE(program);
    SET("R",0,0,1,1);
    SET("V",x,y,w,h);
    for(int pass=0;pass<PASSES;pass++){
        if(pass) glCopyTexImage2D(TEXTURE,0,RGB,x,y,w,h,0);
        SET("T",(int)fxTime,pass,0,0);
        glRects(-1,-1,1,1);
    }
#ifdef OPTICS_CHECK
    checkPixels(x,y,w,h);
#else
    SwapBuffers(dc);
#endif
    return 0;
}

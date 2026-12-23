"""Patches the game engine's own shader source (libs/min/laya.d3.min.js) inside the unpacked bundle.

- PBR and BlinnPhong: hue-preserving highlight shoulder (stops colours clipping to neon/white) and a soft sky rim light.
- BlinnPhong: optional PFWIND variant that sways vertices by their colour alpha (grass and leaves).
"""
import sys
from pathlib import Path

lib = Path(sys.argv[1]) / "libs/min/laya.d3.min.js"
s = lib.read_text(encoding="utf-8")


def sub(old, new, count=1):
    global s
    found = s.count(old)
    if found != count:
        sys.exit(f"engine patch anchor matched {found}x, expected {count}: {old[:80]!r}")
    s = s.replace(old, new)


NL = "\\r\\n" if "color.rgb=mix(color.rgb,u_FogColor,lerpFact);\\r\\n" in s else "\\n"


def tone(var):
    return (f"float pfM=max(max({var}.r,{var}.g),{var}.b);{NL}"
            f"if(pfM>0.62) {var}.rgb*=(0.62+0.40*(1.0-exp(-(pfM-0.62)/0.55)))/pfM;{NL}")


fog = "#ifdef FOG" + NL + "\\t\\tfloat lerpFact=clamp((1.0/gl_FragCoord.w-u_FogStart)/u_FogRange,0.0,1.0);" + NL + "\\t\\t"
sub(fog + "color.rgb=mix(color.rgb,u_FogColor,lerpFact);",
    f"float pfR=pow(clamp(1.0-nv,0.0,1.0),3.0)*(0.45+0.55*clamp(normalWorld.y,-0.4,1.0));{NL}color.rgb+=pfR*(color.rgb*0.9+vec3(0.08,0.09,0.10));{NL}"
    + tone("color") + fog + "color.rgb=mix(color.rgb,u_FogColor,lerpFact);")
sub(fog + "gl_FragColor.rgb=mix(gl_FragColor.rgb,u_FogColor,lerpFact);", tone("gl_FragColor") + fog + "gl_FragColor.rgb=mix(gl_FragColor.rgb,u_FogColor,lerpFact);")

# wind variant, vertex stage of BLINNPHONG
i = s.index('Z.add("BLINNPHONG"')
j = s.index("worldMat = u_WorldMat;", i)
j = s.index("#endif", j) + len("#endif" + NL)
wind = ("#if defined(PFWIND)&&defined(COLOR)&&defined(ENABLEVERTEXCOLOR)" + NL
        + "vec3 pfO=worldMat[3].xyz;float pfP=(pfO.x+position.x)*2.6+(pfO.z+position.z)*2.1;" + NL
        + "float pfS=sin(u_PfTime*1.7+pfP)*0.7+sin(u_PfTime*3.9+pfP*2.3+position.y*9.0)*0.3;" + NL
        + "position.x+=pfS*a_Color.a;position.z+=pfS*a_Color.a*0.6;" + NL + "#endif" + NL)
s = s[:j] + wind + s[j:]
k = s.index("void main()", i)
s = s[:k] + "uniform float u_PfTime;" + NL + s[k:]
u = s.rindex("u_AmbientColor:Z.PERIOD_SCENE", 0, i)
s = s[:u] + "u_PfTime:Z.PERIOD_MATERIAL," + s[u:]
lib.write_text(s, encoding="utf-8")
print("patched engine shaders")

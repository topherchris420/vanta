// Borrowed Consonants • Autopoiesis VIII • Vers3Dynamics
// New synthesis by Codex. No recorded voices or album samples.
// Evaluate whole file to render a mono instrument reel into this directory.
// For headless builds use sclang -D Mouth.scd batch
(
var dir = thisProcess.nowExecutingPath.dirname;
var slot = 3, nrt = List.new, opts = ServerOptions.new;
var put, vowel;
opts.numOutputBusChannels = 1;
opts.numInputBusChannels = 0;
opts.blockSize = 32;
put = { |idx, name, func|
    var def = SynthDef(name, {
        var sig;
        RandSeed.ir(1, 8173 + (idx * 619));
        sig = LeakDC.ar(func.value);
        Out.ar(0, sig * EnvGen.ar(Env.linen(0.0003,2.69,0.12),doneAction:2));
    });
    nrt.add([0.0, [\d_recv, def.asBytes]]);
    nrt.add([0.1 + (idx*slot), [\s_new,name,1000+idx,0,0]]);
};
// The first two share a key. A single "note" can lose its leading edge.
put.(0,\lip, {
    var f = 220 * EnvGen.ar(Env([0.956,1.007,1,0.989],[0.034,0.087,1.02]));
    var push = EnvGen.ar(Env.perc(0.025,0.37,1,-5));
    var v = SinOsc.ar(f, SinOsc.ar(f*2.003,0,0.2+(push*1.3)));
    var glint = SinOsc.ar(f*3.006,0,0.095) + SinOsc.ar(f*1.006,0,0.31);
    ((v+glint)*1.13).tanh * EnvGen.ar(Env([0,1,0.56,0],[0.014,0.127,1.41],-4)) * 0.64
});
put.(1,\tooth, {
    var env = EnvGen.ar(Env.perc(0.001,0.148,1,-6));
    var n = HPF.ar(WhiteNoise.ar,2100)*EnvGen.ar(Env.perc(0.001,0.024));
    var f = XLine.ar(800,224,0.026);
    var k = SinOsc.ar(f,SinOsc.ar(f*3.191,0,env*6)) + (n*0.41);
    k.tanh * env * 0.83
});
// A throat in motion. Two banks of formants sound quite different at one pitch.
vowel = { |start, finish, vibrate|
    var env = EnvGen.ar(Env([0,0.72,0.9,0.58,0.8,0.34,0],[0.11,0.19,0.45,0.34,0.49,0.81],-1));
    var move = EnvGen.ar(Env([0,0.16,1,0.6,0],[0.157,0.22,0.54,1.1],\sine));
    var f = 220*EnvGen.ar(Env([start,1,1,finish],[0.103,0.67,0.58],\sine))
       * (1+(SinOsc.ar(5.12,0.1,0.008*vibrate)*move)+LFNoise2.ar(13,0.0024));
    var source = VarSaw.ar(f,0,0.19) + (Pulse.ar(f*1.004,0.32)*0.29) + (PinkNoise.ar*0.046);
    var vox = BPF.ar(source,465+(move*310),0.21)*2.9 + (BPF.ar(source,1110+(move*480),0.12)*1.85)
      + (BPF.ar(source,2670-(move*400),0.14)*1.35) + (SinOsc.ar(f,0,0.26));
    (vox*1.9).tanh * env * 0.73
};
put.(2,\throat, {vowel.(0.927,0.996,1)});
put.(3,\swallow, {vowel.(1.168,0.89,1.7)});
put.(4,\copper, {
    var f = 220 * EnvGen.kr(Env([1.023,1,0.999],[0.023,0.23]));
    var n = PinkNoise.ar(0.46) * EnvGen.ar(Env.perc(0.0008,0.031));
    var a = Pluck.ar(n,Impulse.kr(0),0.021,1/f,2.25,0.36);
    var ring = Mix.fill(6,{ |i|
        SinOsc.ar(f*(i+1)*(1+(i.squared*0.00031)),i*0.37,1/(1+i))
        * EnvGen.ar(Env.perc(0.0015,1.85/(1+(i*0.63)),1,-5))
    });
    ((a*2)+(ring*0.45)+n).tanh * 0.69
});
put.(5,\wale, {
    var f = 110 * EnvGen.ar(Env([0.94,1,1,1.06,0.994],[0.042,0.21,0.18,0.16],\sine));
    var env = EnvGen.ar(Env([0,1,0.85,0],[0.007,0.38,1.49],-3));
    var buzz = (SinOsc.ar(f,SinOsc.ar(f*1.004)*2.1)*3.7).tanh;
    var sweep = RLPF.ar(buzz,EnvGen.kr(Env([290,1430,360,1720,175],[0.066,0.21,0.17,0.53],\exp)),0.27);
    (sweep*0.58).tanh * env * (0.74+SinOsc.ar(8.07,0,0.23))
});
put.(6,\floor,{
    var drop = EnvGen.ar(Env([1.46,1,1,0.987],[0.019,0.35,0.72],-6));
    var f = 55*drop;
    var sub = SinOsc.ar(f,0,1) + SinOsc.ar(f*2.001,0,0.29) + SinOsc.ar(f*3,0,0.135);
    (sub*1.61).tanh * EnvGen.ar(Env([0,1,0.71,0],[0.009,0.1,1.71],-2))*0.78
});
put.(7,\heel,{
    var body = SinOsc.ar(EnvGen.ar(Env([328,89,49,42],[0.014,0.059,0.41],-5)),0.18);
    var edge = HPF.ar(WhiteNoise.ar,1900)*EnvGen.ar(Env.perc(0.0004,0.013,0.15));
    (body*1.66+edge).tanh * EnvGen.ar(Env.perc(0.0007,0.61,0.85,-7))
});
put.(8,\crack,{
    var m = WhiteNoise.ar;
    var a = EnvGen.ar(Env([0,1,0.023,0.81,0.05,0.73,0],[0.001,0.009,0.001,0.012,0.002,0.155],-4));
    var skin = SinOsc.ar(XLine.ar(531,195,0.031)) * EnvGen.ar(Env.perc(0.0008,0.119,0.68,-6));
    ((BPF.ar(m,1630,0.67)*1.65 + BPF.ar(m,4340,0.45)) * a + skin).tanh*0.87
});
put.(9,\tears,{
    var grit = HPF.ar(WhiteNoise.ar,7300)*0.52;
    var ring = Mix.ar(SinOsc.ar([4522,7313,5566,8590,9186,11109],0,0.064));
    (grit+ring)*EnvGen.ar(Env.perc(0.0005,0.192,0.61,-8))
});
put.(10,\inbreath,{
    var m = PinkNoise.ar;
    var air = BPF.ar(m,XLine.kr(600,3200,0.62),0.35)*1.3 + BPF.ar(m,4530,0.57);
    air * EnvGen.ar(Env([0,0.16,0.61,0.8,0],[0.19,0.32,0.135,0.046],2))
});
put.(11,\staple,{
    var f = XLine.ar(1280,590,0.029);
    var b = Mix.ar(SinOsc.ar(f*[1,1.48,2.71,3.948],0,[0.55,0.27,0.2,0.071]));
    (b+PinkNoise.ar(0.34))*EnvGen.ar(Env.perc(0.0005,0.123,0.9,-7))
});
nrt.add([36.1,[\c_set,0,0]]);
Score(nrt.asArray).recordNRT(
    oscFilePath:dir +/+ "Mouth.osc",outputFilePath:dir +/+ "Mouth.wav",
    sampleRate:48000,headerFormat:"WAV",sampleFormat:"float",options:opts,
    action:{ |result| ("Reel complete, server status " ++ result).postln;
        if(thisProcess.argv.includesEqual("batch")) { result.exit };
    }
);
)

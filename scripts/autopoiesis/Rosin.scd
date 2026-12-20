// The Fifth String  ·  Autopoiesis X  ·  Vers3Dynamics
// A four-string instrument, each string heard at the bridge and at the hand.
// Two percussion sounds are made with the same body resonances.
// Evaluate the whole block or run sclang -D Rosin.scd batch.
// Non-realtime. No microphone or recordings.
(
var dir = thisProcess.nowExecutingPath.dirname;
var tape = List.new, opt = ServerOptions.new, put, belly;
var d = 50.midicps;
opt.numOutputBusChannels = 1;
opt.numInputBusChannels = 0;
opt.blockSize = 32;
belly = { |x|
    var box = Ringz.ar(x, [92, 173, 281, 417, 539, 891, 1584, 2331],
        [0.096, 0.057, 0.12, 0.043, 0.05, 0.024, 0.03, 0.017],
        [0.8, 0.39, 0.61, 0.21, 0.41, 0.18, 0.13, 0.097]).sum;
    (box*0.053) + x
};
put = { |i, name, voice|
    var def = SynthDef(name, {
        var signal;
        RandSeed.ir(1, 2189+(i*179));
        signal = LeakDC.ar(voice.value);
        Out.ar(0, LPF.ar(signal, 11700) * EnvGen.ar(Env.linen(0.00021, 2.69, 0.11), doneAction:2));
    });
    tape.add([0.0, [\d_recv, def.asBytes]]);
    tape.add([0.1 + (3*i), [\s_new, name, 1200+i, 0, 0]]);
};
// I · a thumb, then the wire against the fingerboard. D2.
put.(0, \heel, {
    var f = d * 0.5;
    var tug = EnvGen.ar(Env([1.042, 0.994, 1.008, 1, 0.997], [0.027, 0.045, 0.25, 1.57], -3));
    var snap = LPF.ar(PinkNoise.ar, 3480) * EnvGen.ar(Env.perc(0.0005, 0.023));
    var line = Pluck.ar(snap, Impulse.ar(0), 0.03, f.reciprocal, 3.1, 0.46);
    var wood = Mix.fill(9, { |i|
        var n = i+1;
        SinOsc.ar(f*tug*n*(1+(n.squared*0.00014)), 0.3*i,
            sin(pi*n*0.19)*EnvGen.ar(Env.perc(0.001+n.reciprocal*0.002, 2.22/(n**0.52), 1, -5))/(n**0.73))
    });
    belly.((line * 0.63) + (snap * 0.56) + (wood * 0.33))
});
// II · a picked double bend, sour on the way up, D3 at rest.
put.(1, \buckle, {
    var tug = EnvGen.ar(Env([1.012, 1, 0.996, 1.066, 1.001, 0.998], [0.021, 0.148, 0.048, 0.113, 1.1], \sine));
    var f = d*tug;
    var pad = HPF.ar(WhiteNoise.ar, 1380) * EnvGen.ar(Env.perc(0.0006, 0.033));
    var strings = Mix.fill(15, { |i|
        var n = i+1, pos = 0.147;
        var a = (sin(pi*n*pos) * sin(pi*n*0.073))/(n**1.06);
        var env = EnvGen.ar(Env.perc(0.002+(n*0.00011), 1.92/(n**0.56), 1, -4.1));
        SinOsc.ar(f*n*(1 + (n.squared*0.000063)), 0.1*i, a*env)
    });
    belly.(strings + (pad*0.082))
});
// III · a grainy bow which turns vowel halfway through. D3.
put.(2, \sleepingBow, {
    var arc = EnvGen.ar(Env([0,0.67,1,0.41,0.76,0.51,0],[0.11,0.17,0.21,0.31,0.47,0.92],\sine));
    var hair = LPF.ar(PinkNoise.ar, 8170);
    var f = d * Line.kr(0.968, 1, 0.076) * (1 + (SinOsc.ar(XLine.ar(4.2, 6.1, 1.8),0.3) * arc * 0.009) + (hair * 0.0037));
    var stick = VarSaw.ar(f, 0, 0.076+(arc*0.16)) + (hair * 0.15);
    var throat = BPF.ar(stick, [304+(arc*388), 1121-(arc*173), 2128+(arc*881)], [0.27,0.18,0.23], [1.3,1.2,0.83]).sum;
    belly.(((stick*0.58)+throat).tanh * arc)
});
// IV · thin string, touched at a node. D4.
put.(3, \eyelid, {
    var slide = EnvGen.ar(Env([1.021,1,1.001,0.996],[0.013,0.48,1.6],\sine));
    var f = d*2*slide;
    var clear = SinOsc.ar(f, SinOsc.ar(f*2.006,0,XLine.ar(1.731,0.008,1.9)));
    var glint = SinOsc.ar((f*2.012)-2.8,0.3,0.26) + SinOsc.ar(f*3.017,0,0.084);
    var rasp = BPF.ar(PinkNoise.ar, 3930, 0.49) * EnvGen.ar(Env.perc(0.005,0.087));
    ((clear + glint)*EnvGen.ar(Env([0,1,0.44,0.38,0],[0.008,0.084,0.267,1.74],[-1,-4,1,-5]))) + rasp
});
// I touched with a heel. The lowest note has no time to stay in tune.
put.(4, \shoe, {
    var f = EnvGen.ar(Env([261,104,58,51,44],[0.006,0.026,0.072,0.39],-3));
    var kick = SinOsc.ar(f,0.2,EnvGen.ar(Env.perc(0.001,0.56,1,-5.2)));
    var contact = belly.(BPF.ar(WhiteNoise.ar,1904,0.9)*EnvGen.ar(Env.perc(0.001,0.031)));
    ((kick*1.48)+(contact*0.62)).tanh
});
// II · an audible shift, four ridges of a wound string, no pitch class.
put.(5, \loosen, {
    var n = WhiteNoise.ar;
    var path = EnvGen.ar(Env([910,3530,1187,1750],[0.021,0.049,0.142],\sine));
    var grit = BPF.ar(n,path,0.28)*2.1;
    var nail = Ringz.ar(n*EnvGen.ar(Env.perc(0.0003,0.005)), [538,1477,2629],0.034,[0.17,0.21,0.08]).sum;
    var ridges = LFTri.ar(XLine.ar(55,103,0.1),0,0.43,0.57);
    var hair = HPF.ar(BrownNoise.ar, 510) * 4.4;
    var scrape = (hair*0.64) + grit + SinOsc.ar(path*0.59,0,0.139);
    var catch = EnvGen.ar(Env([0, 1, 0.37, 0.62, 0],[0.009, 0.028, 0.05, 0.122], -3));
    belly.(nail*0.24 + (scrape*(0.4+ridges)*catch))
});
// III · the hair sticks. A brass-like buzz opens and chokes. D3.
put.(6, \updraft, {
    var arc = EnvGen.ar(Env([0.12,1,0.39,0.89,0.17,0.41,0.08],[0.019,0.142,0.073,0.207,0.106,0.534],\sine));
    var f = d * EnvGen.ar(Env([0.76,1.006,1,0.995,0.891,1],[0.051,0.056,0.213,0.155,0.311],\sine));
    var chatter = SinOsc.ar(f,SinOsc.ar(f*1.006,0,arc*5.18)) + (PinkNoise.ar*arc*0.19);
    var vowel = RLPF.ar((chatter*2.4).tanh,245+(arc*1951),0.32);
    belly.(vowel * EnvGen.ar(Env([0,1,0.61,0.97,0],[0.009,0.121,0.23,0.719],-2)))
});
// IV · a little bolt of tin, stopped with the palm.
put.(7, \brightKnot, {
    var pick = HPF.ar(WhiteNoise.ar,2150) * EnvGen.ar(Env.perc(0.00041,0.007));
    var metal = Ringz.ar(pick,[931,1186,2100,3431,4772,7061],[0.06,0.08,0.176,0.11,0.05,0.022],[0.12,0.19,0.32,0.21,0.11,0.08]).sum;
    pick*0.53 + metal
});
// Palm and cuff · a clap with a short paper tail.
put.(8, \cuff, {
    var n = WhiteNoise.ar;
    var roll = EnvGen.ar(Env([0,1,0,0.8,0,0.69,0],[0.0007,0.008,0.002,0.007,0.004,0.17],-3));
    var skin = SinOsc.ar(XLine.ar(301,161,0.078),0,EnvGen.ar(Env.perc(0.001,0.127)));
    belly.(skin*0.44 + (BPF.ar(n,[1923,810,4582],[0.9,0.41,0.61],[0.69,1,0.39]).sum * roll))
});
// A hair running backwards, resolved into a piece of wood.
put.(9, \backOfTheHand, {
    var x = EnvGen.ar(Env([0,0.121,0.39,1,0],[0.12,0.322,0.2,0.048],[2,2,4,-5]));
    var dust = HPF.ar(PinkNoise.ar,810);
    var rush = BPF.ar(dust,719+(x*4637),0.47);
    belly.(rush*x + (SinOsc.ar(780+(x*338),1.3,0.018)*x))
});
tape.add([30.1, [\c_set,0,0]]);
Score(tape.asArray).recordNRT(
    oscFilePath:dir +/+ "Rosin.osc", outputFilePath:dir +/+ "Rosin.wav",
    sampleRate:48000, headerFormat:"WAV", sampleFormat:"float", options:opt,
    action:{ |result| ("Rosin finished, server status " ++ result).postln;
        if(thisProcess.argv.includesEqual("batch")) { result.exit };
    }
);
)

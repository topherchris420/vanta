// After You · Autopoiesis IX · Vers3Dynamics
// Six instruments grown from a single E-flat and a piece of noise.
// Evaluate the whole block, or run sclang -D Petiole.scd batch.
// No server boot, microphone, sound files or third-party UGens.
(
var dir = thisProcess.nowExecutingPath.dirname;
var events = List.new, opts = ServerOptions.new;
var put, f = 63.midicps;
opts.numOutputBusChannels = 1;
opts.numInputBusChannels = 0;
opts.blockSize = 32;
put = { |i, name, voice|
    var def = SynthDef(name, {
        var signal;
        RandSeed.ir(1, 10753+(i*97));
        signal = LeakDC.ar(voice.value);
        Out.ar(0, LPF.ar(signal, 12300) * EnvGen.ar(Env.linen(0.00025, 2.7, 0.11),doneAction:2));
    });
    events.add([0.0, [\d_recv, def.asBytes]]);
    events.add([0.1 + (3*i), [\s_new, name, 1200+i, 0, 0]]);
};
// Stem. A low lip snaps up into a higher whistling mode late in the note.
put.(0, \petiole, {
    var pressure = EnvGen.ar(Env([0,1,0.39,0.85,0.42,0],[0.009,0.07,0.19,0.12,0.79],[-1,-4,2,-3,-5]));
    var lift = EnvGen.ar(Env([0,0,1,0,0],[0.07,0.093,0.15,0.42],\sine));
    var freq = f * EnvGen.ar(Env([0.892,1.013,0.991,1,1,0.981],[0.029,0.026,0.073,0.39,0.31],\sine))
        * (1 + (SinOsc.ar(5.87, 1.5) * lift * 0.013));
    var air = PinkNoise.ar * 0.21;
    var buzz = SinOsc.ar(freq, SinOsc.ar(freq*2.005,0,0.38+(pressure*2.4))+air);
    var split = SinOsc.ar(freq*2.001, SinOsc.ar(freq,0.3,1.2),0.82);
    var hiss = BPF.ar(air, f*(5+(3*lift)),0.38);
    ((buzz*(1-(lift*0.74)))+(split*lift)+hiss).tanh * pressure
});
// Node. A bent length of cane clicked once. Two partials disagree on the octave.
put.(1, \nodeOfCane, {
    var finger = (WhiteNoise.ar * 0.81) + Impulse.ar(0);
    var snap = finger * EnvGen.ar(Env.perc(0.0004,0.019,1,-3));
    var body = DynKlank.ar(`[[1,1.997,2.87,4.33,7.017,10.29],
        [1,0.71,0.19,0.24,0.11,0.071],[0.51,0.31,0.15,0.099,0.051,0.028]],snap,f);
    (body*0.41 + snap).softclip
});
// A small friction choir. Narrow formants give way to three near-unisons.
put.(2, \greenReed, {
    var air = PinkNoise.ar(0.16);
    var bend = EnvGen.ar(Env([0.92,1,1,1.056,1.001,0.982],[0.12,0.395,0.15,0.13,1.21],\sine));
    var env = EnvGen.ar(Env([0,0.58,1,0.43,0.82,0],[0.077,0.32,0.277,0.66,0.94],\sine));
    var y = Mix.fill(3, { |n|
        var freq = f * bend * (0.995 + (n*0.0047) + (LFNoise2.ar(8) * 0.0017));
        var source = VarSaw.ar(freq, n*0.33, 0.34 + (SinOsc.kr(0.61, n, 0.24))) + air;
        var reed = BPF.ar(source, [640,1140,2293][n] * (1 + (env*0.23)), 0.22);
        reed * 2.25 + SinOsc.ar(freq,0,0.149)
    });
    (y*1.74).tanh * env
});
// A bundle of fibres creaks in decelerating pairs, then comes apart.
put.(3, \unweave, {
    var rasp = Mix.fill(13, { |i|
        var t = i / 12;
        var at = ((t**1.6) * 0.33) + ((i%2) * 0.009) + 0.001;
        var hit = TDelay.ar(Impulse.ar(0), at);
        var rub = Decay2.ar(hit, 0.00053, 0.039) * WhiteNoise.ar;
        var tone = BPF.ar(rub, 1130+(i*307), 0.33) + (BPF.ar(rub, 571, 0.65)*0.74);
        tone * (1 - (t*0.74))
    });
    (rasp*2.7).tanh
});
// A traffic-light relay, tumbling into pitched motion.
put.(4, \signal, {
    var motion = XLine.ar(121, 5.2, 0.528);
    var impulse = Impulse.ar(motion);
    var light = Decay2.ar(impulse,0.00037,0.033) * (WhiteNoise.ar(0.12)+SinOsc.ar(f*2.004));
    var relay = Ringz.ar(impulse, [f, f*1.49, f*2.04], [0.046,0.049,0.066], [0.74,0.44,0.32]).sum;
    (light+(relay*0.47)).tanh * EnvGen.ar(Env([0,1,0.37,0.76,0],[0.002,0.094,0.215,0.32]))
});
// The low voice loses friction and runs underneath the tune.
put.(5, \underpass, {
    var freq = f * 0.25 * EnvGen.ar(Env([1.45,1,1.019,1,0.891,0.988],[0.026,0.084,0.53,0.14,0.23],-2));
    var sweep = EnvGen.ar(Env([1,0.05,0.71,0.04,0],[0.095,0.103,0.186,0.72],\sine));
    var carrier = SinOsc.ar(freq, SinOsc.ar(freq*1.003,0.2,sweep*1.91));
    var grind = BPF.ar((carrier*4.2).tanh, 147 + (sweep*501),0.46) * 1.27;
    (carrier + grind).softclip * EnvGen.ar(Env([0,1,0.81,0],[0.003,0.29,1.35],-3))
});
events.add([18.1, [\c_set,0,0]]);
Score(events.asArray).recordNRT(
    oscFilePath:dir +/+ "Petiole.osc", outputFilePath:dir +/+ "Petiole.wav",
    sampleRate:48000, headerFormat:"WAV", sampleFormat:"float", options:opts,
    action:{ |result| ("Stem complete, server status " ++ result).postln;
        if(thisProcess.argv.includesEqual("batch")) { result.exit };
    }
);
)

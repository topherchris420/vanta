// A local 24-second stress test of the two instrument reels. All writes
// go to a private audio bus, no microphone or loudspeaker connections.
// Run as a separate sclang process, never in the artist's live session.
(
var dir = (thisProcess.nowExecutingPath.dirname +/+ "../../public/autopoiesis").standardizePath;
var options = ServerOptions.new;
var srv, exit, didBoot = false, finished = false;
if(thisProcess.argv.includesEqual("batch").not) {
    Error("Use sclang -D Soundcheck.scd batch in its own process. This script quits the interpreter.").throw;
};
options.sampleRate = 48000;
options.numInputBusChannels = 0;
options.numOutputBusChannels = 2;
options.bindAddress = "127.0.0.1";
srv = Server.new(\papercheck, NetAddr("127.0.0.1", 57481), options);
exit = { |code|
    if(finished.not) {
        finished = true;
        if(didBoot) { srv.quit };
        SystemClock.sched(1.2, { code.exit; nil });
    };
};
SystemClock.sched(52, { "Probe timed out".postln; exit.value(2); nil });
srv.waitForBoot({
    didBoot = true;
    Routine({
        var buf, bus, watch, meter, room, bank, count = 0, high = 0.0, peak = 0.0, averages = List.new, warmPeak = 0.0;
        buf = ["Mouth.wav","Petiole.wav"].collect { |name| Buffer.read(srv,dir +/+ name) };
        bus = Bus.audio(srv,2);
        SynthDef(\reedProof, { |bufnum=0, speed=1, pan=0, out=16, offset=0|
            var sig = PlayBuf.ar(1,bufnum,BufRateScale.kr(bufnum)*speed,1,offset,1);
            var tone = RLPF.ar(sig, 1300 + (SinOsc.kr(0.33,offset.mod(5))*700),0.6);
            var sound = LeakDC.ar(sig + CombL.ar(tone,0.067,0.043,0.36)*0.52);
            Out.ar(out,Pan2.ar(sound,pan,0.013))
        }).send(srv);
        SynthDef(\readRoom, { |busnum=16|
            var sig = In.ar(busnum,2);
            SendReply.kr(Impulse.kr(4),'/pressure',Amplitude.kr(sig,0.003,0.11))
        }).send(srv);
        srv.sync;
        [\rate, srv.sampleRate, \internalBus, bus.index, \frames, buf.collect(_.numFrames)].postln;
        if((bus.index < 2) or: { buf.any({|b| b.numFrames < 100}) }) {
            exit.value(3);
        } {
            watch = OSCFunc({ |m| count = count + 1; high = high.max(m[3].abs).max(m[4].abs) },'/pressure',srv.addr);
            bank = Group.new(srv);
            room = Synth.after(bank,\readRoom,[\busnum,bus.index]);
            24.do { |i|
                var b = buf[i % 2], bend = [0, 5, 9, 3, -2].wrapAt(i);
                Synth.head(bank,\reedProof,[\bufnum,b.bufnum,\out,bus.index,\pan,i.linlin(0,23,-0.95,0.95),
                    \speed,(bend+(i div: 5)*0.067).midiratio,\offset,i*6931]);
            };
            srv.sync;
            24.do { |i|
                1.wait;
                averages.add(srv.avgCPU);
                peak = peak.max(srv.peakCPU);
                if(i >= 5) { warmPeak = warmPeak.max(srv.peakCPU) };
                if(i%6==5) { [\second,i+1,\synths,srv.numSynths,\avgCpu,srv.avgCPU,\peakCpu,srv.peakCPU].postln };
            };
            [\meanReportedCPU,averages.mean,\peakReportedCPU,peak,\afterFiveSeconds,warmPeak,\meterReplies,count,\peakEnvelope,high].postln;
            watch.free; room.free; bank.free; bus.free; buf.do(_.free);
            srv.sync;
            exit.value(if((count >= 80) and: {high > 0.001}, 0, 4));
        };
    }).play(SystemClock);
}, 80, { "Server boot failed".postln; exit.value(1) });
)

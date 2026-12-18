(function () {
  'use strict';

  function create() {
    var ctx = null;
    var master = null;
    var noiseBuffer = null;
    var thrustGain = null;
    var thrustSource = null;
    var muted = false;
    var thrusting = false;

    function buildNoise(ac) {
      var length = Math.floor(ac.sampleRate * 1.2);
      var buffer = ac.createBuffer(1, length, ac.sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    function startThrust(ac) {
      if (thrustSource) return;
      thrustSource = ac.createBufferSource();
      thrustSource.buffer = noiseBuffer;
      thrustSource.loop = true;
      var filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.7;
      thrustGain = ac.createGain();
      thrustGain.gain.value = 0;
      thrustSource.connect(filter);
      filter.connect(thrustGain);
      thrustGain.connect(master);
      thrustSource.start(0);
    }

    function ensure() {
      if (ctx) {
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
      }
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.55;
        master.connect(ctx.destination);
        noiseBuffer = buildNoise(ctx);
        startThrust(ctx);
      } catch (err) {
        ctx = null;
        master = null;
      }
      return ctx;
    }

    function now() {
      return ctx ? ctx.currentTime : 0;
    }

    function noiseBurst(power, startFreq, endFreq, duration, level) {
      var ac = ensure();
      if (!ac) return;
      var src = ac.createBufferSource();
      src.buffer = noiseBuffer;
      var filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(startFreq, now());
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), now() + duration);
      var gain = ac.createGain();
      gain.gain.setValueAtTime(level * power, now());
      gain.gain.exponentialRampToValueAtTime(0.0001, now() + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(now());
      src.stop(now() + duration + 0.02);
    }

    function tone(type, from, to, duration, level, delay) {
      var ac = ensure();
      if (!ac) return;
      var t = now() + (delay || 0);
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + duration);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(level, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    }

    return {
      ensure: ensure,
      get muted() {
        return muted;
      },
      setMuted: function (value) {
        muted = !!value;
        if (master && ctx) {
          master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.03);
        }
        if (muted) {
          thrusting = false;
          if (thrustGain && ctx) thrustGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        }
      },
      setThrust: function (on) {
        if (thrusting === on) return;
        thrusting = on;
        if (!ctx) return;
        if (thrustGain) {
          thrustGain.gain.setTargetAtTime(on && !muted ? 0.055 : 0, ctx.currentTime, 0.06);
        }
      },
      shoot: function () {
        tone('square', 780, 190, 0.09, 0.07);
        tone('sine', 1180, 420, 0.06, 0.03);
      },
      explosion: function (power) {
        var p = power || 1;
        noiseBurst(p, 1100, 90, 0.34 + p * 0.16, 0.16);
        tone('sine', 150, 42, 0.3 + p * 0.12, 0.08);
      },
      ufoPing: function () {
        tone('triangle', 620, 300, 0.18, 0.045);
        tone('triangle', 460, 240, 0.16, 0.03, 0.1);
      },
      extra: function () {
        tone('sine', 523.25, 523.25, 0.1, 0.06);
        tone('sine', 659.25, 659.25, 0.1, 0.06, 0.1);
        tone('sine', 783.99, 783.99, 0.16, 0.07, 0.2);
      },
      gameOver: function () {
        tone('sawtooth', 320, 58, 0.9, 0.08);
        tone('square', 160, 40, 0.9, 0.05);
        noiseBurst(1, 700, 70, 0.7, 0.1);
      }
    };
  }

  window.NeonAudio = { create: create };
})();

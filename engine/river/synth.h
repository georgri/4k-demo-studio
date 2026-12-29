// Integer-only soundtrack: brown-noise traffic, two trains (rumble + wheel clacks) whose
// loudness follows their distance to the camera, a thud when the phone lands, then fade-out.
// Train motion must match A/B in scene.frag. Shared by main.c and tools/wav.c.
#pragma once

#define RATE 22050
#define SECONDS 109
#define SAMPLES (SECONDS * RATE)

static int clamp256(int x)
{
	return x < 0 ? 0 : x > 256 ? 256 : x;
}

// Wheel clacks in a ++-++-||-||- rhythm: 12 slots of 2 m per 24 m, | being a quieter echo of +.
static const int bogies[4] = {{{music.bogies}}};

static int clacks(int x)
{
	int e = 0, k;
	for (k = 0; k < 4; k++) {
		int d = ((x - bogies[k]) % 24000 + 24000) % 24000, m = d % 12000;
		if (m < 600) e += (600 - m) * (d < 12000 ? 3 : 1);
	}
	return e;
}

// Loudness (0..256) of a 200 m train spanning [lo, lo + 200 m] heard from x = 1.4 m, 118 m away.
static int loudness(int lo)
{
	int d = lo > {{listenerX}} ? lo - {{listenerX}} : lo + 200000 < {{listenerX}} ? {{listenerX}} - lo - 200000 : 0;
	int q = 118000 * 256 / (d + 118000);
	return q * q >> 8;
}

static void synth(short *out)
{
	unsigned r = {{synth.seed}};
	int brown = 0, rumble = 0, clack = 0, muffled = 0, i;
	for (i = 0; i < SAMPLES; i++) {
		int ms = i * 40 / 882;
		int a = {{music.speed}} * ms - {{trainA}};
		int c = {{music.speed}} * ms - {{trainC}};
		int b = {{trainB}} - {{music.speed}} * (ms < 57000 ? ms + 5000 : ms - 55000);
		int w, s, e = ms - {{dropMs}};
		r = r * 1103515245 + 12345;
		w = (int)(r >> 16) - 32768;
		brown += (w >> {{synth.brown}}) - (brown >> 8);
		rumble += (w - rumble) >> {{synth.rumble}};
		clack += (w - clack) >> {{synth.clack}};
		s = {{synth.traffic}} ? brown * ({{synth.traffic}} + (ms / 28 % 500 < 250 ? ms / 28 % 250 : 250 - ms / 28 % 250) / 3) >> 8 : 0;
		s += (rumble * 3 + clack / 1800 * clacks(a)) * loudness(a - 200000) * {{synth.train}} >> 11;
		s += (rumble * 3 + clack / 1800 * clacks(c)) * loudness(c - 200000) * {{synth.train}} >> 11;
		s += (rumble * 3 + clack / 1800 * clacks(-b)) * loudness(b) * {{synth.train}} >> 11;
		if (e >= 4000) {
			int t = e - 4000;
			if (t < 150) s += ((i / 400 & 1) * 2 - 1) * (150 - t) * {{synth.impact}};
			muffled += (s - muffled) >> 4;
			s = muffled * clamp256((8000 - e) * 256 / 3500) >> 8;
		}
		out[i] = s > 32767 ? 32767 : s < -32768 ? -32768 : s;
	}
}

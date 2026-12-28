// Writes the two Effekseer effects the black hole is fed with.
//
//   gas.efkefc    the disk: filaments, clouds and dark lanes on their orbits,
//                 and the hot knots that flare near the inner edge
//   flare.efkefc  a write event: one stream arrives, winds in and lights up
//
// Both are drawn from straight above, into a texture. The shader in
// lib/blackHole then bends the light, so nothing here is drawn in perspective.
// Colour is not colour yet. It says what the gas is doing:
//
//   red    how much glowing gas there is
//   green  how much hotter it is than its orbit alone would make it
//   blue   how much cold dust is in the way
//
// The output opens in the Effekseer editor.
using System;
using System.IO;
using System.Text.Json;
using Effekseer;
using Effekseer.Data;

static class Author
{
	const float FramesPerSecond = 60.0f;
	// plasma.png. Effekseer measures texture coordinates in pixels.
	const float StripLength = 512.0f;
	const float StripWidth = 128.0f;

	static float inner;
	static float outer;
	static float orbitRate;
	static string texture;

	// Kepler's third law: degrees a frame at radius r.
	static float Orbit(float r) => orbitRate / MathF.Pow(r, 1.5f) / FramesPerSecond * 180.0f / MathF.PI;

	static float Lerp(float a, float b, float t) => a + (b - a) * t;

	static void Range(Effekseer.Data.Value.FloatWithRandom value, float min, float max)
	{
		// Max first: each setter clamps against the other.
		value.SetMax(Math.Max(min, max));
		value.SetMin(Math.Min(min, max));
	}

	static void Range(Effekseer.Data.Value.IntWithRandom value, int min, int max)
	{
		value.SetMax(Math.Max(min, max));
		value.SetMin(Math.Min(min, max));
	}

	sealed class Arc
	{
		public string Name;
		public float RadiusMin, RadiusMax;
		public float Width;
		public float SweepMin, SweepMax;
		// Set for a knot that shears out along its orbit as it ages.
		public float SweepEnd;
		public int LifeMin, LifeMax;
		public float Every;
		public float Delay, DelaySpread;
		public int Count;
		public float Spin = 1.0f;
		public float Shrink;
		public int Red, Green, Blue;
		public float Strength = 1.0f;
		public int Alpha = 255;
		public float FadeIn = 0.35f, FadeOut = 0.45f;
		public AlphaBlendType Blend = AlphaBlendType.Add;
	}

	// One orbit's worth of gas. Every arc is an Effekseer ring cut to a crescent
	// whose two ends fade out, turning at the rate its radius allows.
	static Node AddArc(NodeBase parent, Arc arc)
	{
		var node = parent.AddChild();
		node.Name.SetValue(arc.Name);

		var common = node.CommonValues;
		if (arc.Count > 0) common.MaxGeneration.Value.SetValue(arc.Count);
		else common.MaxGeneration.Infinite.SetValue(true);
		Range(common.Life, arc.LifeMin, arc.LifeMax);
		Range(common.Generation.GenerationTime, arc.Every * 0.6f, arc.Every * 1.4f);
		Range(common.Generation.GenerationTimeOffset, arc.Delay, arc.Delay + arc.DelaySpread);

		var middle = MathF.Sqrt(arc.RadiusMin * arc.RadiusMax);
		var degrees = Orbit(middle) * arc.Spin;
		node.RotationValues.Type.SetValue(RotationValues.ParamaterType.PVA);
		Range(node.RotationValues.PVA.Rotation.Z, 0, 360);
		Range(node.RotationValues.PVA.Velocity.Z, degrees * 0.985f, degrees * 1.015f);

		// The ring is drawn at radius one and scaled out to its orbit.
		node.ScalingValues.Type.SetValue(ScaleValues.ParamaterType.SinglePVA);
		Range(node.ScalingValues.SinglePVA.Scale, arc.RadiusMin, arc.RadiusMax);
		if (arc.Shrink > 0) Range(node.ScalingValues.SinglePVA.Velocity, -arc.Shrink * 1.3f, -arc.Shrink * 0.7f);

		var look = node.RendererCommonValues;
		look.ColorTexture.SetAbsolutePath(texture);
		look.Filter.SetValue(RendererCommonValues.FilterType.Linear);
		look.Wrap.SetValue(RendererCommonValues.WrapType.Repeat);
		look.AlphaBlend.SetValue(arc.Blend);
		look.ZTest.SetValue(false);
		look.ZWrite.SetValue(false);
		look.EmissiveScaling.SetValue(arc.Strength);
		look.FadeInType.SetValue(RendererCommonValues.FadeInMethod.Use);
		look.FadeIn.Frame.SetValue(arc.LifeMin * arc.FadeIn);
		look.FadeOutType.SetValue(RendererCommonValues.FadeOutMethod.WithinLifetime);
		look.FadeOut.Frame.SetValue(arc.LifeMin * arc.FadeOut);

		// A different stretch of the strip for each arc, sliding slowly along it.
		look.UV.SetValue(RendererCommonValues.UVType.Scroll);
		Range(look.UVScroll.Start.X, 0, StripLength);
		Range(look.UVScroll.Start.Y, 0, 0);
		var turns = Math.Max(0.12f, arc.SweepMax / 360.0f);
		Range(look.UVScroll.Size.X, StripLength * turns * 0.8f, StripLength * turns * 1.3f);
		Range(look.UVScroll.Size.Y, StripWidth, StripWidth);
		Range(look.UVScroll.Speed.X, -0.2f, 0.2f);
		Range(look.UVScroll.Speed.Y, 0, 0);

		node.DrawingValues.Type.SetValue(RendererValues.ParamaterType.Ring);
		var ring = node.DrawingValues.Ring;
		ring.VertexCount.SetValue(64);
		ring.Outer_Fixed.Location.X.SetValue(1.0f + arc.Width * 0.5f);
		ring.Inner_Fixed.Location.X.SetValue(1.0f - arc.Width * 0.5f);
		ring.RingShape.Type.SetValue(RingShapeType.Crescent);
		var crescent = ring.RingShape.Crescent;
		var fade = Math.Min(arc.SweepMin * 0.5f, 60.0f);
		crescent.StartingFade.SetValue(fade);
		crescent.EndingFade.SetValue(fade);
		if (arc.SweepEnd > 0)
		{
			crescent.EndingAngle.SetValue(FixedRandomEasingType.Easing);
			Range(crescent.EndingAngle_Easing.Start, arc.SweepMin, arc.SweepMax);
			Range(crescent.EndingAngle_Easing.End, arc.SweepEnd * 0.8f, arc.SweepEnd * 1.2f);
		}
		else
		{
			crescent.EndingAngle.SetValue(FixedRandomEasingType.Random);
			Range(crescent.EndingAngle_Random, arc.SweepMin, arc.SweepMax);
		}
		ring.OuterColor_Fixed.SetValue(arc.Red, arc.Green, arc.Blue, 0);
		ring.CenterColor_Fixed.SetValue(arc.Red, arc.Green, arc.Blue, arc.Alpha);
		ring.InnerColor_Fixed.SetValue(arc.Red, arc.Green, arc.Blue, 0);
		return node;
	}

	static void Gas()
	{
		Core.New();
		Core.Root.Children[0].Name.SetValue("disk");
		var disk = Core.Root.Children[0];
		disk.CommonValues.Removal.WhenLifeIsExtinct.SetValue(false);
		disk.DrawingValues.Type.SetValue(RendererValues.ParamaterType.None);

		const int bands = 20;
		for (var band = 0; band < bands; band++)
		{
			// Bands crowd toward the hole, where neighbouring orbits differ most.
			var from = inner * MathF.Pow(outer / inner, band / (float)bands);
			var to = inner * MathF.Pow(outer / inner, (band + 1) / (float)bands);
			var depth = (band + 0.5f) / bands;
			var life = (int)Lerp(420, 900, depth);

			AddArc(disk, new Arc
			{
				Name = $"filaments {band + 1}", RadiusMin = from, RadiusMax = to,
				Width = Lerp(0.045f, 0.060f, depth), SweepMin = 70, SweepMax = 260,
				LifeMin = life, LifeMax = life * 2, Every = life * 1.5f / 9,
				Shrink = 0.00004f, Red = 255, Green = 0, Blue = 0, Alpha = 150,
			});
			AddArc(disk, new Arc
			{
				Name = $"threads {band + 1}", RadiusMin = from, RadiusMax = to,
				Width = Lerp(0.012f, 0.018f, depth), SweepMin = 40, SweepMax = 160,
				LifeMin = life / 2, LifeMax = life, Every = life * 0.75f / 7,
				Shrink = 0.00006f, Red = 255, Green = 40, Blue = 0, Alpha = 210,
			});
			if (band % 2 == 0)
			{
				AddArc(disk, new Arc
				{
					Name = $"clouds {band / 2 + 1}", RadiusMin = from, RadiusMax = to * 1.05f,
					Width = 0.24f, SweepMin = 120, SweepMax = 330,
					LifeMin = life, LifeMax = life * 2, Every = life * 1.5f / 4,
					Red = 255, Green = 0, Blue = 0, Alpha = 90,
				});
			}
			else
			{
				AddArc(disk, new Arc
				{
					Name = $"dark lanes {band / 2 + 1}", RadiusMin = from, RadiusMax = to,
					Width = Lerp(0.05f, 0.10f, depth), SweepMin = 80, SweepMax = 280,
					LifeMin = life, LifeMax = life * 2, Every = life * 1.5f / 4,
					Red = 0, Green = 0, Blue = 255, Alpha = 190,
				});
			}
		}

		// Knots of reconnecting field, of the kind seen circling Sagittarius A*.
		// Each starts as a point and is drawn out along its orbit as it cools.
		AddArc(disk, new Arc
		{
			Name = "hot spots", RadiusMin = inner * 1.02f, RadiusMax = inner * 1.32f,
			Width = 0.075f, SweepMin = 9, SweepMax = 16, SweepEnd = 120,
			LifeMin = 260, LifeMax = 460, Every = 170, Red = 255, Green = 190, Blue = 0,
			Strength = 2.2f, FadeIn = 0.12f, FadeOut = 0.75f,
		});
		AddArc(disk, new Arc
		{
			Name = "outer knots", RadiusMin = inner * 1.4f, RadiusMax = inner * 2.2f,
			Width = 0.04f, SweepMin = 6, SweepMax = 12, SweepEnd = 70,
			LifeMin = 360, LifeMax = 640, Every = 120, Red = 255, Green = 90, Blue = 0,
			Strength = 1.6f, FadeIn = 0.15f, FadeOut = 0.7f,
		});
	}

	static void Flare()
	{
		Core.New();
		var stream = Core.Root.Children[0];
		stream.Name.SetValue("write");
		stream.CommonValues.Removal.WhenLifeIsExtinct.SetValue(false);
		stream.CommonValues.Removal.WhenAllChildrenAreRemoved.SetValue(true);
		stream.DrawingValues.Type.SetValue(RendererValues.ParamaterType.None);

		// The stream winds in ring by ring, each lit a little after the last.
		const int steps = 9;
		for (var step = 0; step < steps; step++)
		{
			var t = step / (float)(steps - 1);
			var radius = Lerp(outer * 0.8f, inner * 1.06f, MathF.Pow(t, 0.7f));
			AddArc(stream, new Arc
			{
				Name = $"infall {step + 1}", RadiusMin = radius * 0.985f, RadiusMax = radius * 1.015f,
				Width = Lerp(0.035f, 0.10f, t), SweepMin = Lerp(30, 90, t), SweepMax = Lerp(50, 150, t),
				SweepEnd = Lerp(110, 330, t), LifeMin = 90, LifeMax = 140, Count = 3, Every = 3,
				Delay = step * 7, DelaySpread = 6, Shrink = 0.0014f,
				Red = 255, Green = (int)Lerp(90, 255, t), Blue = 0,
				Strength = Lerp(1.4f, 3.2f, t), FadeIn = 0.16f, FadeOut = 0.8f,
			});
		}
		// What reaches the inner edge lights the whole of it.
		AddArc(stream, new Arc
		{
			Name = "inner edge", RadiusMin = inner * 1.03f, RadiusMax = inner * 1.08f,
			Width = 0.11f, SweepMin = 300, SweepMax = 355, LifeMin = 110, LifeMax = 130,
			Count = 3, Every = 5, Delay = 52, Red = 255, Green = 255, Blue = 0,
			Strength = 3.0f, FadeIn = 0.14f, FadeOut = 0.82f,
		});
	}

	static int Main(string[] args)
	{
		if (args.Length != 2)
		{
			Console.Error.WriteLine("usage: author <disk.json> <output folder>");
			return 2;
		}

		using (var disk = JsonDocument.Parse(File.ReadAllText(args[0])))
		{
			inner = disk.RootElement.GetProperty("innerRadius").GetSingle();
			outer = disk.RootElement.GetProperty("outerRadius").GetSingle();
			orbitRate = disk.RootElement.GetProperty("orbitRate").GetSingle();
		}
		var folder = Path.GetFullPath(args[1]);
		texture = Path.Combine(folder, "plasma.png");

		Core.Initialize("en");
		foreach (var (name, build) in new (string, Action)[] { ("gas", Gas), ("flare", Flare) })
		{
			build();
			var path = Path.Combine(folder, name + ".efkefc");
			Core.SaveTo(path);
			Console.WriteLine($"{path}: {new FileInfo(path).Length} bytes");
		}
		return 0;
	}
}

using System.IO;
using System.Media;

namespace FolioReader.Services;

/// <summary>
/// Synthesizes a clean 2-second harmonic startup chime WAV in memory and plays it offline
/// using built-in Windows SoundPlayer (zero external audio files required).
/// </summary>
public static class StartupSoundService
{
    public static void PlayStartupChime()
    {
        Task.Run(() =>
        {
            try
            {
                byte[] wav = BuildChimeWavBytes();
                using var ms = new MemoryStream(wav);
                using var player = new SoundPlayer(ms);
                player.PlaySync();
            }
            catch
            {
                // Ignore if audio device is unavailable
            }
        });
    }

    private static byte[] BuildChimeWavBytes()
    {
        const int sampleRate = 22050;
        const double durationSec = 2.0;
        int numSamples = (int)(sampleRate * durationSec);
        int dataSize = numSamples * 2; // 16-bit mono

        using var ms = new MemoryStream(44 + dataSize);
        using var bw = new BinaryWriter(ms);

        // RIFF WAVE header
        bw.Write(System.Text.Encoding.ASCII.GetBytes("RIFF"));
        bw.Write(36 + dataSize);
        bw.Write(System.Text.Encoding.ASCII.GetBytes("WAVE"));
        bw.Write(System.Text.Encoding.ASCII.GetBytes("fmt "));
        bw.Write(16);          // PCM chunk size
        bw.Write((short)1);    // Audio format: PCM
        bw.Write((short)1);    // Channels: Mono
        bw.Write(sampleRate);
        bw.Write(sampleRate * 2); // Byte rate
        bw.Write((short)2);    // Block align
        bw.Write((short)16);   // Bits per sample
        bw.Write(System.Text.Encoding.ASCII.GetBytes("data"));
        bw.Write(dataSize);

        // Soft Cmaj9 glass chord arpeggio lasting 2 seconds
        (double Freq, double StartSec)[] notes =
        {
            (523.25, 0.00), // C5
            (659.25, 0.14), // E5
            (783.99, 0.28), // G5
            (987.77, 0.42), // B5
            (1174.66, 0.56) // D6
        };

        for (int i = 0; i < numSamples; i++)
        {
            double t = (double)i / sampleRate;
            double sample = 0.0;

            foreach (var (freq, start) in notes)
            {
                if (t < start) continue;
                double age = t - start;
                double attack = Math.Min(1.0, age / 0.04);
                double decay = Math.Exp(-age * 2.2);
                sample += Math.Sin(2.0 * Math.PI * freq * age) * attack * decay * 0.18;
            }

            // Gentle master fade-out at end
            if (t > 1.7)
                sample *= Math.Max(0.0, (2.0 - t) / 0.3);

            short pcm = (short)Math.Clamp(sample * short.MaxValue, short.MinValue, short.MaxValue);
            bw.Write(pcm);
        }

        return ms.ToArray();
    }
}

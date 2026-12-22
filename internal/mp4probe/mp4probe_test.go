package mp4probe

import (
	"bytes"
	"encoding/binary"
	"testing"

	"github.com/stretchr/testify/require"
)

func box(name string, payloads ...[]byte) []byte {
	payload := bytes.Join(payloads, nil)
	out := binary.BigEndian.AppendUint32(nil, uint32(len(payload)+8))
	return append(append(out, name...), payload...)
}

func mvhd(timescale, duration uint32) []byte {
	payload := make([]byte, 100)
	binary.BigEndian.PutUint32(payload[12:], timescale)
	binary.BigEndian.PutUint32(payload[16:], duration)
	return box("mvhd", payload)
}

func track(handler, codec string) []byte {
	hdlr := make([]byte, 24)
	copy(hdlr[8:], handler)
	entry := make([]byte, 78)
	binary.BigEndian.PutUint16(entry[24:], 1280)
	binary.BigEndian.PutUint16(entry[26:], 720)
	stsd := box("stsd", []byte{0, 0, 0, 0, 0, 0, 0, 1}, box(codec, entry))
	return box("trak", box("mdia", box("hdlr", hdlr), box("minf", box("stbl", stsd))))
}

func file(boxes ...[]byte) []byte {
	return append(box("ftyp", []byte("isom\x00\x00\x00\x00")), bytes.Join(boxes, nil)...)
}

func TestDurationMs(t *testing.T) {
	audio := file(box("moov", mvhd(600, 1500), track("soun", "mp4a")), box("mdat", []byte("frames")))
	require.EqualValues(t, 2500, DurationMs(audio), "an audio file has a length too")
	require.Zero(t, DurationMs([]byte("not an MP4 at all")))
	require.Zero(t, DurationMs(nil))
}

func TestProbe(t *testing.T) {
	movie := box("moov", mvhd(600, 1500), track("soun", "mp4a"), track("vide", "avc1"))
	media := box("mdat", []byte("frames"))
	want := Info{DurationMs: 2500, Width: 1280, Height: 720, Codec: "avc1"}

	largeMedia := append([]byte{0, 0, 0, 1}, "mdat"...)
	largeMedia = append(binary.BigEndian.AppendUint64(largeMedia, 22), "frames"...)
	openMedia := append([]byte{0, 0, 0, 0}, "mdatframes"...)
	fragmented := box("moov", mvhd(1000, 0), track("vide", "avc1"),
		box("mvex", box("mehd", []byte{0, 0, 0, 0, 0, 0, 0x09, 0xc4})))
	for name, content := range map[string][]byte{
		"header first":       file(movie, media),
		"header last":        file(media, movie),
		"64-bit media size":  file(movie, largeMedia),
		"media to file end":  file(movie, openMedia),
		"fragmented, length": file(fragmented, box("moof"), media),
	} {
		t.Run(name, func(t *testing.T) {
			got, err := Probe(bytes.NewReader(content))
			require.NoError(t, err)
			want := want
			want.HasAudio = name != "fragmented, length"
			require.Equal(t, want, got)
		})
	}

	hugeHeader := append(file(), 0x7f, 0xff, 0xff, 0xff)
	for name, tc := range map[string]struct {
		content []byte
		want    error
	}{
		"empty":            {nil, ErrNotMP4},
		"text":             {[]byte("not a video at all"), ErrNotMP4},
		"webm":             {[]byte("\x1a\x45\xdf\xa3\x01\x00\x00\x00\x00\x00\x00\x1f"), ErrNotMP4},
		"no header":        {file(media), ErrMalformed},
		"cut short":        {file(movie, media)[:len(file(movie, media))-3], ErrMalformed},
		"cut in header":    {file(movie)[:60], ErrMalformed},
		"oversized header": {append(hugeHeader, "moov"...), ErrMalformed},
		"audio only":       {file(box("moov", mvhd(600, 1500), track("soun", "mp4a")), media), ErrNoVideo},
		"no media":         {file(movie), ErrNoVideo},
		"no duration":      {file(box("moov", mvhd(600, 0), track("vide", "avc1")), media), ErrNoDuration},
		"no timescale":     {file(box("moov", mvhd(0, 10), track("vide", "avc1")), media), ErrNoDuration},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := Probe(bytes.NewReader(tc.content))
			require.ErrorIs(t, err, tc.want)
		})
	}

	_, err := Probe(bytes.NewReader(file(box("moov", mvhd(600, 1500), track("vide", "apcn")), media)))
	var codec *UnsupportedCodecError
	require.ErrorAs(t, err, &codec)
	require.Equal(t, "apcn", codec.Codec)
}

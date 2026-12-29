// Package mp4probe checks that an upload is an MP4 a browser can play, without decoding it.
// It reads the file once from start to end and keeps only the movie header in memory.
package mp4probe

import (
	"encoding/binary"
	"errors"
	"fmt"
	"io"
)

// maxMovieBoxBytes bounds the `moov` box held in memory. A day of 60 fps video stays below it.
const maxMovieBoxBytes = 32 * 1024 * 1024

var (
	// ErrNotMP4 means the file does not start like an MP4.
	ErrNotMP4 = errors.New("the file is not an MP4 video")
	// ErrMalformed means a box is cut short or has an impossible size.
	ErrMalformed = errors.New("the MP4 file is incomplete or damaged")
	// ErrNoVideo means there is no video track or no media data.
	ErrNoVideo = errors.New("the MP4 file has no video track")
	// ErrNoDuration means the header does not say how long the video is, as in some
	// recordings that were streamed to disk and never finished.
	ErrNoDuration = errors.New("the MP4 file does not say how long it is; export it again from a video editor")
)

// UnsupportedCodecError names a video codec browsers cannot play.
type UnsupportedCodecError struct{ Codec string }

func (e *UnsupportedCodecError) Error() string {
	return fmt.Sprintf("the video codec %q does not play in browsers; use H.264", e.Codec)
}

// Info describes a valid video.
type Info struct {
	DurationMs int64
	Width      int
	Height     int
	// Codec is the sample entry's four-character code, such as avc1.
	Codec string
	// HasAudio reports whether there is a sound track.
	HasAudio bool
}

// H.264, HEVC, AV1 and VP9 sample entries.
var playableCodecs = map[string]struct{}{
	"avc1": {}, "avc3": {}, "hvc1": {}, "hev1": {}, "av01": {}, "vp09": {},
}

// Probe reads the file from r. A read error is returned as it is; every other error is one of
// this package's. The reader can have bytes left when Probe fails.
func Probe(r io.Reader) (Info, error) {
	var movie []byte
	first, hasMedia := true, false
	for {
		boxType, size, toEnd, err := readBoxHeader(r)
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			if first && errors.Is(err, ErrMalformed) {
				return Info{}, ErrNotMP4
			}
			return Info{}, err
		}
		if first && boxType != "ftyp" {
			return Info{}, ErrNotMP4
		}
		first = false
		if boxType == "mdat" && (toEnd || size > 0) {
			hasMedia = true
		}
		if boxType == "moov" && movie == nil {
			limit := int64(maxMovieBoxBytes) + 1
			if !toEnd {
				if size >= limit {
					return Info{}, ErrMalformed
				}
				limit = size
			}
			movie, err = io.ReadAll(io.LimitReader(r, limit))
			if err != nil {
				return Info{}, err
			}
			if (!toEnd && int64(len(movie)) != size) || len(movie) > maxMovieBoxBytes {
				return Info{}, ErrMalformed
			}
			continue
		}
		if toEnd {
			if _, err := io.Copy(io.Discard, r); err != nil {
				return Info{}, err
			}
			break
		}
		if _, err := io.CopyN(io.Discard, r, size); err != nil {
			if errors.Is(err, io.EOF) {
				return Info{}, ErrMalformed
			}
			return Info{}, err
		}
	}
	if first {
		return Info{}, ErrNotMP4
	}
	if movie == nil {
		return Info{}, ErrMalformed
	}
	info, err := parseMovie(movie)
	if err != nil {
		return Info{}, err
	}
	if !hasMedia {
		return Info{}, ErrNoVideo
	}
	return info, nil
}

// readBoxHeader returns a top-level box's type and payload size. toEnd marks a box that runs
// to the end of the file.
func readBoxHeader(r io.Reader) (boxType string, size int64, toEnd bool, err error) {
	var header [8]byte
	if _, err := io.ReadFull(r, header[:]); err != nil {
		if errors.Is(err, io.ErrUnexpectedEOF) {
			return "", 0, false, ErrMalformed
		}
		return "", 0, false, err
	}
	boxType = string(header[4:8])
	switch declared := binary.BigEndian.Uint32(header[:4]); {
	case declared == 0:
		return boxType, 0, true, nil
	case declared == 1:
		var large [8]byte
		if _, err := io.ReadFull(r, large[:]); err != nil {
			if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
				return "", 0, false, ErrMalformed
			}
			return "", 0, false, err
		}
		value := binary.BigEndian.Uint64(large[:])
		if value < 16 || value > 1<<62 {
			return "", 0, false, ErrMalformed
		}
		return boxType, int64(value) - 16, false, nil
	case declared < 8:
		return "", 0, false, ErrMalformed
	default:
		return boxType, int64(declared) - 8, false, nil
	}
}

// eachBox calls visit for every box directly inside data.
func eachBox(data []byte, visit func(boxType string, payload []byte)) error {
	for len(data) >= 8 {
		size, header := uint64(binary.BigEndian.Uint32(data)), uint64(8)
		switch size {
		case 0:
			size = uint64(len(data))
		case 1:
			if len(data) < 16 {
				return ErrMalformed
			}
			size, header = binary.BigEndian.Uint64(data[8:]), 16
		}
		if size < header || size > uint64(len(data)) {
			return ErrMalformed
		}
		visit(string(data[4:8]), data[header:size])
		data = data[size:]
	}
	return nil
}

// child returns the first box at the path, or nil.
func child(data []byte, path ...string) []byte {
	for _, name := range path {
		var found []byte
		_ = eachBox(data, func(boxType string, payload []byte) {
			if found == nil && boxType == name {
				found = payload
			}
		})
		if found == nil {
			return nil
		}
		data = found
	}
	return data
}

func parseMovie(movie []byte) (Info, error) {
	var info Info
	hasVideo := false
	err := eachBox(movie, func(boxType string, payload []byte) {
		if boxType != "trak" {
			return
		}
		handler := child(payload, "mdia", "hdlr")
		if len(handler) < 12 {
			return
		}
		if string(handler[8:12]) == "soun" {
			info.HasAudio = true
		}
		if hasVideo || string(handler[8:12]) != "vide" {
			return
		}
		// stsd: version and flags, entry count, then the first sample entry.
		entry := child(payload, "mdia", "minf", "stbl", "stsd")
		if len(entry) < 8+36 {
			return
		}
		entry = entry[8:]
		hasVideo = true
		info.Codec = string(entry[4:8])
		info.Width = int(binary.BigEndian.Uint16(entry[32:]))
		info.Height = int(binary.BigEndian.Uint16(entry[34:]))
	})
	if err != nil {
		return Info{}, err
	}
	if !hasVideo || info.Width == 0 || info.Height == 0 {
		return Info{}, ErrNoVideo
	}
	if _, ok := playableCodecs[info.Codec]; !ok {
		return Info{}, &UnsupportedCodecError{Codec: info.Codec}
	}
	info.DurationMs = movieDurationMs(movie)
	if info.DurationMs <= 0 {
		return Info{}, ErrNoDuration
	}
	return info, nil
}

// DurationMs is the length of an MP4, M4A or QuickTime file held in memory, whatever its codecs.
// It is 0 when the file does not say.
func DurationMs(file []byte) int64 {
	return movieDurationMs(child(file, "moov"))
}

// movieDurationMs reads `mvhd`, or `mehd` for a fragmented file. It returns 0 when neither
// has a duration.
func movieDurationMs(movie []byte) int64 {
	header := child(movie, "mvhd")
	if len(header) < 20 {
		return 0
	}
	var timescale uint32
	var duration uint64
	if header[0] == 1 {
		if len(header) < 32 {
			return 0
		}
		timescale, duration = binary.BigEndian.Uint32(header[20:]), binary.BigEndian.Uint64(header[24:])
	} else {
		timescale = binary.BigEndian.Uint32(header[12:])
		// All ones means the duration is not known.
		if value := binary.BigEndian.Uint32(header[16:]); value != 1<<32-1 {
			duration = uint64(value)
		}
	}
	if duration == 0 {
		switch extends := child(movie, "mvex", "mehd"); {
		case len(extends) >= 12 && extends[0] == 1:
			duration = binary.BigEndian.Uint64(extends[4:])
		case len(extends) >= 8 && extends[0] == 0:
			duration = uint64(binary.BigEndian.Uint32(extends[4:]))
		}
	}
	// Longer than this is damage, not a video, and would overflow below.
	if timescale == 0 || duration > 1<<50 {
		return 0
	}
	return int64(duration * 1000 / uint64(timescale))
}

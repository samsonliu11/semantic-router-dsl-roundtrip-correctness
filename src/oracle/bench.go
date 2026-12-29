package main

import (
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/vllm-project/semantic-router/src/semantic-router/pkg/dsl"
)

// route writes a DSL route with n model references that use every attribute the DSL can hold.
func route(n int) string {
	var b strings.Builder
	b.WriteString("ROUTE r {\n  PRIORITY 1\n  MODEL ")
	for i := range n {
		if i > 0 {
			b.WriteString(",\n        ")
		}
		fmt.Fprintf(&b, `"model-%d" (reasoning = %t, effort = "high", mode = "enabled", reasoning_description = "Prefer \"fast\" answers {%d}.", lora = "adapter", weight = 0.25, rung = %d)`, i, i%2 == 0, i, i+1)
	}
	b.WriteString("\n  RETENTION { move: \"up\" }\n}\n")
	return b.String()
}

// bench prints one JSON line per size, operation and repetition: nanoseconds, bytes and allocations
// of a batch. Usage: oracle bench REPETITIONS SIZE...
func bench() {
	reps, _ := strconv.Atoi(os.Args[2])
	enc := json.NewEncoder(os.Stdout)
	for _, arg := range os.Args[3:] {
		n, _ := strconv.Atoi(arg)
		src := route(n)
		cfg, errs := dsl.Compile(src)
		if len(errs) > 0 {
			panic(errs[0])
		}
		batch := max(1, 200/n)
		for _, op := range []struct {
			name string
			run  func()
		}{
			{"parse", func() { _, _ = dsl.Parse(src) }},
			{"compile", func() { _, _ = dsl.Compile(src) }},
			{"decompile", func() { _, _ = dsl.Decompile(cfg) }},
			{"ast-json", func() {
				prog, _ := dsl.Parse(src)
				_, _ = json.Marshal(dsl.ProgramToJSON(prog))
			}},
		} {
			for range 5 { // warm-up, not reported
				op.run()
			}
			for rep := range reps {
				runtime.GC()
				var before, after runtime.MemStats
				runtime.ReadMemStats(&before)
				start := time.Now()
				for range batch {
					op.run()
				}
				ns := time.Since(start).Nanoseconds()
				runtime.ReadMemStats(&after)
				_ = enc.Encode(map[string]any{
					"op": op.name, "models": n, "rep": rep, "source_bytes": len(src),
					"ns":     float64(ns) / float64(batch),
					"bytes":  float64(after.TotalAlloc-before.TotalAlloc) / float64(batch),
					"allocs": float64(after.Mallocs-before.Mallocs) / float64(batch),
				})
			}
		}
	}
}

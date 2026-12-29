// Command oracle runs the unmodified Go DSL package of one upstream revision on JSON lines from
// standard input, one request and one answer per line. scripts/setup.sh copies it into
// src/semantic-router/cmd/oracle of each checked-out revision, so that the package under test is
// the revision's own. It adds no DSL logic: it calls the package and projects the result.
package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"os"
	"strings"
	"unicode/utf16"

	"gopkg.in/yaml.v3"

	"github.com/vllm-project/semantic-router/src/semantic-router/pkg/config"
	"github.com/vllm-project/semantic-router/src/semantic-router/pkg/dsl"
	"github.com/vllm-project/semantic-router/src/semantic-router/pkg/dsl/editor"
)

type request struct {
	ID  int    `json:"id"`
	Op  string `json:"op"`
	Src string `json:"src"`
	N   []int  `json:"n"` // merge: iteration counts to report
}

// ref is the projection of a config.ModelRef. Pointers and omitted keys keep "absent" apart from
// false; a zero weight or rung is reported as such because the Go type cannot tell it from unset.
type ref struct {
	Model       string  `json:"model"`
	LoRA        string  `json:"lora,omitempty"`
	Weight      float64 `json:"weight,omitempty"`
	Rung        int     `json:"rung,omitempty"`
	Reasoning   *bool   `json:"reasoning,omitempty"`
	Description string  `json:"reasoningDescription,omitempty"`
	Mode        string  `json:"mode,omitempty"`
	Effort      string  `json:"effort,omitempty"`
	ParamSize   string  `json:"paramSize,omitempty"`
}

type decision struct {
	Recipe     string  `json:"recipe,omitempty"`
	Name       string  `json:"name"`
	Refs       []ref   `json:"refs"`
	Iterations [][]ref `json:"iterations,omitempty"`
}

type answer struct {
	ID        int                `json:"id"`
	Errors    []string           `json:"errors,omitempty"`
	Stage     string             `json:"stage,omitempty"`
	AST       any                `json:"ast,omitempty"`
	Diags     []string           `json:"diags,omitempty"`
	Decisions []decision         `json:"decisions,omitempty"`
	Loaded    string             `json:"loaded,omitempty"` // names a loaded configuration, to find duplicate files
	After     map[int][]decision `json:"after,omitempty"`
	DSL       string             `json:"dsl,omitempty"`
	Blocks    []block            `json:"blocks,omitempty"`
	Tokens    int                `json:"tokens,omitempty"`
}

type block struct {
	Head  []string `json:"head"`
	Start int      `json:"start"` // UTF-16 offsets, as JavaScript counts them
	End   int      `json:"end"`   // offset after the closing brace
}

func text(errs []error) []string {
	var out []string
	for _, e := range errs {
		out = append(out, e.Error())
	}
	return out
}

func refs(models []config.ModelRef, params map[string]config.ModelParams) []ref {
	out := make([]ref, 0, len(models))
	for _, m := range models {
		out = append(out, ref{
			Model: m.Model, LoRA: m.LoRAName, Weight: m.Weight, Rung: m.Rung, Reasoning: m.UseReasoning,
			Description: m.ReasoningDescription, Mode: m.ReasoningMode, Effort: m.ReasoningEffort,
			ParamSize: params[m.Model].ParamSize,
		})
	}
	return out
}

// project lists the model references of every decision.
func project(cfg *config.RouterConfig) []decision {
	var out []decision
	add := func(recipe string, d config.Decision) {
		p := decision{Recipe: recipe, Name: d.Name, Refs: refs(d.ModelRefs, cfg.ModelConfig)}
		for _, it := range d.CandidateIterations {
			p.Iterations = append(p.Iterations, refs(it.Models, nil))
		}
		out = append(out, p)
	}
	for _, r := range cfg.RoutingDecisionRefs() {
		add(string(r.Recipe), *r.Decision)
	}
	return out
}

// name gives two files the same name when the loader makes the same decisions of them.
func name(cfg *config.RouterConfig) string {
	all := []any{project(cfg)}
	for _, r := range cfg.RoutingDecisionRefs() {
		all = append(all, string(r.Recipe), r.Decision)
	}
	b, err := yaml.Marshal(all)
	if err != nil {
		log.Fatal(err)
	}
	return digest(string(b))
}

func digest(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:8])
}

// blocks lists the top-level blocks of a source as the DSL lexer delimits them.
func blocks(src string) ([]block, int, []error) {
	tokens, errs := dsl.Lex(src)
	if len(errs) > 0 {
		return nil, 0, errs
	}
	lines := strings.SplitAfter(src, "\n")
	starts := make([]int, len(lines)+1)
	for i, l := range lines {
		starts[i+1] = starts[i] + len(utf16.Encode([]rune(l)))
	}
	offset := func(p dsl.Position) int {
		line := []rune(lines[p.Line-1])
		return starts[p.Line-1] + len(utf16.Encode(line[:p.Column-1]))
	}
	var out []block
	depth, head := 0, []string{}
	start := -1
	for _, t := range tokens {
		switch t.Type {
		case dsl.TOKEN_LBRACE:
			depth++
		case dsl.TOKEN_RBRACE:
			depth--
			if depth == 0 && start >= 0 {
				out = append(out, block{Head: head, Start: start, End: offset(t.Pos) + 1})
				head, start = []string{}, -1
			}
		case dsl.TOKEN_EOF:
		default:
			if depth == 0 {
				if start < 0 {
					start = offset(t.Pos)
				}
				if len(head) < 3 {
					head = append(head, t.Literal)
				}
			}
		}
	}
	return out, len(tokens), nil
}

func handle(q request) (a answer) {
	a.ID = q.ID
	defer func() {
		if r := recover(); r != nil {
			a.Errors, a.Stage = []string{fmt.Sprint(r)}, "panic"
		}
	}()
	switch q.Op {
	case "parse": // what the Builder receives
		res := editor.Parse(q.Src)
		a.AST = res.AST
		for _, d := range res.Diagnostics {
			a.Diags = append(a.Diags, fmt.Sprintf("%v: %s", d.Level, d.Message))
		}
		if res.ErrorCount > 0 || res.Error != "" {
			a.Stage = "parse"
			a.Errors = append(a.Errors, fmt.Sprintf("%d: %s", res.ErrorCount, res.Error))
		}
	case "compile":
		cfg, errs := dsl.Compile(q.Src)
		if len(errs) > 0 {
			a.Errors, a.Stage = text(errs), "compile"
			return a
		}
		a.Decisions = project(cfg)
	case "decompile":
		cfg, err := config.ParseYAMLBytesDeferringEnv([]byte(q.Src))
		if err != nil {
			a.Errors, a.Stage = []string{err.Error()}, "load"
			return a
		}
		a.Decisions = project(cfg)
		if a.DSL, err = dsl.Decompile(cfg); err != nil {
			a.Errors, a.Stage = []string{err.Error()}, "decompile"
		}
	case "merge": // an unedited deploy: load, decompile, compile, merge into the base, load
		want := map[int]bool{}
		last := 0
		for _, n := range q.N {
			want[n], last = true, max(last, n)
		}
		base := []byte(q.Src)
		cfg, err := config.ParseYAMLBytesDeferringEnv(base)
		if err != nil {
			a.Errors, a.Stage = []string{err.Error()}, "load"
			return a
		}
		a.Decisions, a.Loaded, a.After = project(cfg), name(cfg), map[int][]decision{}
		for i := 1; i <= last; i++ {
			fail := func(stage string, errs ...error) answer {
				a.Errors, a.Stage = text(errs), fmt.Sprintf("%s@%d", stage, i)
				return a
			}
			source, err := dsl.Decompile(cfg)
			if err != nil {
				return fail("decompile", err)
			}
			if i == 1 {
				a.DSL = source
			}
			compiled, errs := dsl.Compile(source)
			if len(errs) > 0 {
				return fail("compile", errs...)
			}
			if base, err = dsl.MergeRoutingIntoBase(compiled, base); err != nil {
				return fail("merge", err)
			}
			if cfg, err = config.ParseYAMLBytesDeferringEnv(base); err != nil {
				return fail("reload", err)
			}
			if want[i] {
				a.After[i] = project(cfg)
			}
		}
	case "blocks":
		var errs []error
		if a.Blocks, a.Tokens, errs = blocks(q.Src); len(errs) > 0 {
			a.Errors, a.Stage = text(errs), "lex"
		}
	default:
		a.Errors, a.Stage = []string{"unknown operation " + q.Op}, "usage"
	}
	return a
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "bench" {
		bench()
		return
	}
	in := bufio.NewReaderSize(os.Stdin, 1<<20)
	out := bufio.NewWriterSize(os.Stdout, 1<<20)
	enc := json.NewEncoder(out)
	enc.SetEscapeHTML(false)
	for {
		line, err := in.ReadBytes('\n')
		if len(line) > 1 {
			var q request
			if e := json.Unmarshal(line, &q); e != nil {
				log.Fatal(e)
			}
			if e := enc.Encode(handle(q)); e != nil {
				log.Fatal(e)
			}
		}
		if in.Buffered() == 0 {
			out.Flush()
		}
		if err == io.EOF {
			return
		} else if err != nil {
			log.Fatal(err)
		}
	}
}

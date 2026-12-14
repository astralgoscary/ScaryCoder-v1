#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <tree_sitter/api.h>

#ifdef SCARY_SYNTAX_CLI
#include <stdio.h>
#else
#include <jni.h>
#endif

#define MAX_BYTES (128u * 1024u)
#define MAX_MILLISECONDS 500u

const TSLanguage *tree_sitter_cpp(void);
const TSLanguage *tree_sitter_python(void);
const TSLanguage *tree_sitter_java(void);

struct Input {
    const char *text;
    uint32_t size;
    uint64_t deadline;
};

static uint64_t monotonic_ms(void) {
    struct timespec ts;
    if (clock_gettime(CLOCK_MONOTONIC, &ts) != 0) return 0;
    return (uint64_t)ts.tv_sec * 1000u + (uint64_t)ts.tv_nsec / 1000000u;
}

static bool timed_out(TSParseState *state) {
    const struct Input *input = state->payload;
    return monotonic_ms() >= input->deadline;
}

static const char *input_read(void *payload, uint32_t offset, TSPoint position, uint32_t *bytes_read) {
    (void)position;
    const struct Input *input = payload;
    if (offset >= input->size) {
        *bytes_read = 0;
        return "";
    }
    *bytes_read = input->size - offset;
    return input->text + offset;
}

static uint32_t text_column(const struct Input *input, uint32_t offset, TSPoint pos) {
    if (offset > input->size || pos.column > offset) return 1;
    uint32_t column = 1;
    for (uint32_t i = offset - pos.column; i < offset; i++) {
        if (((unsigned char)input->text[i] & 0xc0u) != 0x80u) column++;
    }
    return column;
}

static TSNode leaf_error(TSNode root, uint64_t deadline) {
    TSTreeCursor cursor = ts_tree_cursor_new(root);
    TSNode selected = root;
    while (monotonic_ms() < deadline && ts_tree_cursor_goto_first_child(&cursor)) {
        bool found = false;
        do {
            TSNode current = ts_tree_cursor_current_node(&cursor);
            if (ts_node_has_error(current) || ts_node_is_missing(current) || ts_node_is_error(current)) {
                selected = current;
                found = true;
                break;
            }
        } while (monotonic_ms() < deadline && ts_tree_cursor_goto_next_sibling(&cursor));
        if (!found) break;
    }
    ts_tree_cursor_delete(&cursor);
    return selected;
}

static bool check_python_blocks(TSNode root, const struct Input *input, int result[3]) {
    // The Python grammar tolerates an empty suite so editors can recover during typing.
    // Treat it as incomplete code instead of reporting success.
    TSTreeCursor cursor = ts_tree_cursor_new(root);
    unsigned visited = 0;
    bool ok = true;
    for (;;) {
        if ((visited++ & 63u) == 0u && monotonic_ms() >= input->deadline) {
            ok = false;
            break;
        }
        TSNode node = ts_tree_cursor_current_node(&cursor);
        if (strcmp(ts_node_type(node), "block") == 0) {
            bool has_statement = false;
            uint32_t children = ts_node_named_child_count(node);
            for (uint32_t j = 0; j < children; j++) {
                if (!ts_node_is_extra(ts_node_named_child(node, j))) {
                    has_statement = true;
                    break;
                }
                if ((j & 63u) == 0u && monotonic_ms() >= input->deadline) {
                    ok = false;
                    break;
                }
            }
            if (!ok) break;
            if (!has_statement) {
                TSPoint pos = ts_node_start_point(node);
                result[0] = 2;
                result[1] = (int)pos.row + 1;
                result[2] = (int)text_column(input, ts_node_start_byte(node), pos);
                break;
            }
        }
        if (ts_tree_cursor_goto_first_child(&cursor)) continue;
        while (!ts_tree_cursor_goto_next_sibling(&cursor)) {
            if (!ts_tree_cursor_goto_parent(&cursor)) goto finished;
        }
    }
finished:
    ts_tree_cursor_delete(&cursor);
    return ok;
}

static void check(int lang, const char *source, uint32_t size, int result[3]) {
    result[0] = -1;
    result[1] = result[2] = 0;
    if (size > MAX_BYTES) return;

    const TSLanguage *language;
    switch (lang) {
        case 0: language = tree_sitter_cpp(); break;
        case 1: language = tree_sitter_python(); break;
        case 2: language = tree_sitter_java(); break;
        default: return;
    }

    TSParser *parser = ts_parser_new();
    if (!parser) return;
    if (!ts_parser_set_language(parser, language)) {
        ts_parser_delete(parser);
        return;
    }

    struct Input input = {source, size, monotonic_ms() + MAX_MILLISECONDS};
    TSInput ts_input = {&input, input_read, TSInputEncodingUTF8, NULL};
    TSParseOptions options = {&input, timed_out};
    TSTree *tree = ts_parser_parse_with_options(parser, NULL, ts_input, options);
    if (tree != NULL) {
        TSNode node = ts_tree_root_node(tree);
        if (ts_node_has_error(node)) {
            node = leaf_error(node, input.deadline);
            TSPoint pos = ts_node_start_point(node);
            result[0] = ts_node_is_missing(node) ? 2 : 1;
            result[1] = (int)pos.row + 1;
            result[2] = (int)text_column(&input, ts_node_start_byte(node), pos);
        } else {
            result[0] = 0;
            if (lang == 1 && !check_python_blocks(node, &input, result)) result[0] = -1;
        }
        ts_tree_delete(tree);
    }
    ts_parser_delete(parser);
}

#ifndef SCARY_SYNTAX_CLI
JNIEXPORT jintArray JNICALL Java_app_scarycoder_studio_SyntaxCheck_checkNative(
    JNIEnv *env, jclass klass, jint lang, jbyteArray input
) {
    (void)klass;
    if (!input) return NULL;
    jsize size = (*env)->GetArrayLength(env, input);
    if (size > (jsize)MAX_BYTES) return NULL;
    char *source = malloc((size_t)size + 1u);
    if (!source) return NULL;
    (*env)->GetByteArrayRegion(env, input, 0, size, (jbyte *)source);
    if ((*env)->ExceptionCheck(env)) {
        free(source);
        return NULL;
    }
    int checked[3];
    check(lang, source, (uint32_t)size, checked);
    free(source);

    jintArray out = (*env)->NewIntArray(env, 3);
    if (out) {
        jint native_result[] = { checked[0], checked[1], checked[2] };
        (*env)->SetIntArrayRegion(env, out, 0, 3, native_result);
    }
    return out;
}
#else
int main(int argc, char **argv) {
    if (argc != 2) return 2;
    char *text = malloc(MAX_BYTES + 1u);
    if (!text) return 2;
    uint32_t size = (uint32_t)fread(text, 1, MAX_BYTES + 1u, stdin);
    int checked[3];
    check(atoi(argv[1]), text, size, checked);
    printf("%d %d %d\n", checked[0], checked[1], checked[2]);
    free(text);
    return 0;
}
#endif

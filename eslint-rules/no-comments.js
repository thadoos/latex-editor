export default {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      noComment:
        "Comments are not allowed. Make the code explain itself; report hacks and decisions to the user instead.",
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === "Shebang") continue;
          context.report({ loc: comment.loc, messageId: "noComment" });
        }
      },
    };
  },
};

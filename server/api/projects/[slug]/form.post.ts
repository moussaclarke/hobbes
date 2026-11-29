import davClient from "~/server/utils/davClient";
import { sendEmail } from "~/server/utils/email";
import { formEventToTask } from "~/server/utils/formEventToTask";
import { validateFormEventWithLLM } from "~/server/utils/validateFormWithLLM";
import {
  getProjectNotificationEmail,
  getProjectPrompt,
} from "~/server/utils/projects";
import { requireProject } from "~/server/utils/projectAccess";

export default defineEventHandler(async (event) => {
  const project = requireProject(event, getRouterParam(event, "slug"));
  const body = await readBody(event);

  let aiResponse;

  if (!body.aiResponse) {
    try {
      aiResponse = await validateFormEventWithLLM(
        event,
        getProjectPrompt(project),
      );
    } catch (error) {
      aiResponse = {
        valid: true, // true because we should let it pass so as not to block the user
        feedback: "Failed to validate form event with LLM",
        response: error instanceof Error ? error.message : undefined,
      };
    }
  } else {
    aiResponse = body.aiResponse;
  }

  if (!body.aiResponse && !aiResponse.valid) {
    return {
      success: false,
      message: aiResponse.feedback,
      aiResponse,
    };
  }

  const task = await formEventToTask(event);

  try {
    // Create the task on the CalDAV server
    await davClient.createTask(
      project.calendar,
      task.vcalendar,
      `${task.uid}.ics`,
    );

    // Send email notification
    await sendEmail({
      to: getProjectNotificationEmail(project),
      subject: `[${project.calendar}] New Task Created: ${task.formattedSummary}`,
      text: `
    A new task has been created:

    From: ${task.email ?? "unknown"}
    Type: ${body.issueType}
    Summary: ${body.summary}
    Priority: ${body.priority}
    Description: ${body.description}
    AI Response: ${aiResponse.response}

    Context:
    ${body.context}
          `.trim(),
      html: `
    <h2>New Task Created</h2>
    <p><strong>From:</strong> ${task.email ?? "unknown"}</p>
    <p><strong>Type:</strong> ${body.issueType}</p>
    <p><strong>Summary:</strong> ${body.summary}</p>
    <p><strong>Priority:</strong> ${body.priority}</p>
    <p><strong>Description:</strong><br>${body.description.trim()}</p>
    <p><strong>Context:</strong><br>${body.context.trim()}</p>
    <p><strong>AI Response:</strong><br>${aiResponse.response}</p>
          `.trim(),
    });

    return {
      success: true,
      message: "Task created successfully",
      aiResponse,
    };
  } catch (error) {
    throw createError({
      statusCode: 500,
      message: "Failed to create task or send notification",
      cause: error instanceof Error ? error : undefined,
    });
  }
});

# Broadwing EOC voice handoff

Keep the inbound phone assistant and website microphone assistant separate. Preserve the existing voice, model, transcriber, authenticated server and phone number assignment. The Worker’s VAPI_ASSISTANT_ID selects only the website assistant.

1. Deploy the Worker with the authenticated `/api/voice-webhook` handler. Preserve the assistant-level server URL and `x-vapi-secret` header. The Worker rejects unauthenticated requests.
2. Set the first message and interruption flag from [vapi-broadwing.json](vapi-broadwing.json). Use [the phone prompt](vapi-assistant-system-prompt.md) and all three JSON tools for telephone calls. Use [the browser prompt](vapi-browser-system-prompt.md) with only endCall and request_broadwing_contact for microphone sessions. Clear the old tool IDs. Leave the end message empty so automated pitches can be ended silently.
3. Keep tool-calls and end-of-call-report enabled. The synchronous function inherits the assistant server. A confirmed demo requires a name and email. A callback requires a name and number. Provide a callback email only on request. Only a saved request receives a success response. End reports can attach artifacts to that record, never create one.
4. Browser audio cannot transfer to the phone network. Keep the direct call and text links visible. Inbound telephone calls use the single transfer destination. There is no outbound calling feature.
5. Compare the active prompt, greeting, channel-specific tools, webhook authentication and destination against the release. Test a human request, an explicit demo, a pitch and silence without dialing. A real telephone test requires permission from the recipient.

The older workflow guide is historical. Do not attach it to either channel.

# Island Mountain voice assistant

Use [the Broadwing system message](vapi-assistant-system-prompt.md) and [the greeting and tool definitions](vapi-broadwing.json) together. [Setup and release checks](vapi-setup.md) cover inbound calls and web microphones.

The public number goes directly to Basho. The AI screens calls on the existing inbound Vapi line. An explicit request for a person is enough for a transfer. Demo scheduling and callbacks are handled by Basho.

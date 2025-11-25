// Follow this guide to deploy: https://supabase.com/docs/guides/functions/deploy
// 1. supabase functions new sms-webhook
// 2. Copy this code into supabase/functions/sms-webhook/index.ts
// 3. supabase functions deploy sms-webhook

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

serve(async (req) => {
    try {
        // SMS Everyone sends data via HTTP GET query parameters
        // Example: ?username=xyz&password=xyz&originator=614...&message_text=Hello

        // 1. Parse Query Parameters
        const url = new URL(req.url);
        const params = url.searchParams;

        const messageText = params.get('message_text') || "";
        const originator = params.get('originator'); // The customer's phone number

        // 2. Check for "YES" confirmation
        if (messageText.toUpperCase().includes("YES") && originator) {

            // Initialize Supabase Client
            const supabaseClient = createClient(
                Deno.env.get('SUPABASE_URL') ?? '',
                Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
            )

            // Find the pending appointment for this phone number
            const { data: appointment, error } = await supabaseClient
                .from('appointments')
                .select('*')
                .eq('customer_phone', originator)
                .eq('status', 'pending')
                .order('created_at', { ascending: false })
                .limit(1)
                .single()

            if (appointment) {
                // Update status to confirmed
                await supabaseClient
                    .from('appointments')
                    .update({ status: 'confirmed' })
                    .eq('id', appointment.id)

                console.log(`Appointment ${appointment.id} confirmed via SMS from ${originator}`);
            }
        }

        // 3. Respond with "0" as required by SMS Everyone documentation
        // "You must respond with nothing but a 0 (zero)... No HTML. Just plain text."
        return new Response("0", {
            headers: { "Content-Type": "text/plain" },
        })

    } catch (error) {
        console.error("Webhook Error:", error.message);
        // Even on error, we might want to return 0 to stop retries, or return error code.
        // Documentation implies strict "0" for success.
        return new Response("0", {
            headers: { "Content-Type": "text/plain" },
        })
    }
})

// Follow this guide to deploy: https://supabase.com/docs/guides/functions/deploy
// 1. supabase functions new poll-sms-replies
// 2. Copy this code into supabase/functions/poll-sms-replies/index.ts
// 3. supabase functions deploy poll-sms-replies --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

// Placeholder URL - Update this with the exact endpoint from documentation
const SMS_API_URL = "https://api.smseveryone.com/api/replies";
const SMS_USERNAME = Deno.env.get('SMS_USERNAME') ?? '';
const SMS_PASSWORD = Deno.env.get('SMS_PASSWORD') ?? '';

serve(async (req) => {
    try {
        // 1. Initialize Supabase Client (Service Role for Admin access)
        const supabaseClient = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        )

        console.log("Polling SMS Replies (Basic Auth)...");

        // 2. Prepare Basic Auth Header
        const authString = btoa(`${SMS_USERNAME}:${SMS_PASSWORD}`);

        // 3. Fetch Replies from SMS Provider (POST with Empty Body)
        const response = await fetch(SMS_API_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Basic ${authString}`,
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({})
        });

        if (!response.ok) {
            const text = await response.text();
            throw new Error(`SMS API Error (${response.status}): ${text}`);
        }

        // Assuming API returns JSON array of messages
        // Format example: [{ "from": "...", "body": "YES", "id": "..." }]
        const messages = await response.json();

        if (!Array.isArray(messages) || messages.length === 0) {
            console.log("No new messages.");
            return new Response(JSON.stringify({ message: "No new messages" }), { headers: { "Content-Type": "application/json" } });
        }

        const results = [];

        // 4. Process each message
        for (const msg of messages) {
            // Adjust keys based on actual API response structure
            const fromNumber = msg.from || msg.originator || msg.sender;
            const body = (msg.body || msg.message || msg.text || "").toUpperCase();

            // Log the incoming message to sms_logs
            await supabaseClient.from('sms_logs').insert({
                direction: 'inbound',
                status: 'delivered',
                // campaign_id: null, 
                // user_id: ... 
            });

            if (body.includes("YES")) {
                // Find matching pending appointment
                const { data: appointment } = await supabaseClient
                    .from('appointments')
                    .select('*')
                    .eq('customer_phone', fromNumber)
                    .eq('status', 'pending')
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .single();

                if (appointment) {
                    // Update status to confirmed
                    await supabaseClient
                        .from('appointments')
                        .update({ status: 'confirmed' })
                        .eq('id', appointment.id);

                    results.push(`Confirmed appointment ${appointment.id} for ${fromNumber}`);
                } else {
                    results.push(`Received YES from ${fromNumber} but no pending appointment found.`);
                }
            }
        }

        return new Response(JSON.stringify({ processed: results }), {
            headers: { "Content-Type": "application/json" },
        })

    } catch (error) {
        console.error("Polling Error:", error.message);
        return new Response(JSON.stringify({ error: error.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
        })
    }
})

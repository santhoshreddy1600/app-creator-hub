import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface SendOTPRequest {
  phone: string;
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { phone }: SendOTPRequest = await req.json();
    console.log("Sending OTP to phone:", phone);

    // Validate phone number format
    if (!phone || !/^\+?[1-9]\d{1,14}$/.test(phone)) {
      return new Response(
        JSON.stringify({ error: "Invalid phone number format" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    console.log("OTP generated for phone:", phone.slice(-4));

    // Get Twilio credentials
    const twilioAccountSid = Deno.env.get("TWILIO_ACCOUNT_SID");
    const twilioAuthToken = Deno.env.get("TWILIO_AUTH_TOKEN");
    const twilioPhoneNumber = Deno.env.get("TWILIO_PHONE_NUMBER");

    if (!twilioAccountSid || !twilioAuthToken || !twilioPhoneNumber) {
      console.error("Missing Twilio credentials:", {
        hasAccountSid: !!twilioAccountSid,
        hasAuthToken: !!twilioAuthToken,
        hasPhoneNumber: !!twilioPhoneNumber
      });
      return new Response(
        JSON.stringify({ 
          error: "SMS service not configured properly. Please check Twilio credentials." 
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    console.log("Twilio credentials found, attempting to send via SMS and WhatsApp...");

    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${twilioAccountSid}/Messages.json`;
    const authHeader = btoa(`${twilioAccountSid}:${twilioAuthToken}`);
    const messageBody = `Your Archit Plan verification code is: ${otp}. Valid for 10 minutes.`;

    // Send via both SMS and WhatsApp for better delivery
    const sendSMS = async () => {
      try {
        const response = await fetch(twilioUrl, {
          method: "POST",
          headers: {
            "Authorization": `Basic ${authHeader}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            To: phone,
            From: twilioPhoneNumber,
            Body: messageBody,
          }),
        });

        if (response.ok) {
          console.log("✓ SMS sent successfully");
          return { success: true, channel: 'SMS' };
        } else {
          const errorText = await response.text();
          console.error("✗ SMS failed:", response.status, errorText);
          return { success: false, channel: 'SMS', error: errorText };
        }
      } catch (error: any) {
        console.error("✗ SMS error:", error.message);
        return { success: false, channel: 'SMS', error: error.message };
      }
    };

    const sendWhatsApp = async () => {
      try {
        const response = await fetch(twilioUrl, {
          method: "POST",
          headers: {
            "Authorization": `Basic ${authHeader}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            To: `whatsapp:${phone}`,
            From: `whatsapp:${twilioPhoneNumber}`,
            Body: messageBody,
          }),
        });

        if (response.ok) {
          console.log("✓ WhatsApp sent successfully");
          return { success: true, channel: 'WhatsApp' };
        } else {
          const errorText = await response.text();
          console.error("✗ WhatsApp failed:", response.status, errorText);
          return { success: false, channel: 'WhatsApp', error: errorText };
        }
      } catch (error: any) {
        console.error("✗ WhatsApp error:", error.message);
        return { success: false, channel: 'WhatsApp', error: error.message };
      }
    };

    // Send both in parallel
    const [smsResult, whatsappResult] = await Promise.all([
      sendSMS(),
      sendWhatsApp()
    ]);

    // Check if at least one succeeded
    const atLeastOneSuccess = smsResult.success || whatsappResult.success;
    
    if (!atLeastOneSuccess) {
      console.error("Both SMS and WhatsApp failed");
      return new Response(
        JSON.stringify({ 
          error: "Failed to send OTP via SMS and WhatsApp",
          details: "Please check your Twilio account settings and WhatsApp configuration"
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    const successChannels = [
      smsResult.success && 'SMS',
      whatsappResult.success && 'WhatsApp'
    ].filter(Boolean).join(' and ');
    
    console.log(`OTP sent successfully via: ${successChannels}`);

    // Store OTP in database
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Delete ALL old OTPs for this phone number (both verified and unverified)
    await supabase
      .from("otp_verifications")
      .delete()
      .eq("phone", phone);

    // Insert new OTP with 10-minute expiration
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { error: dbError } = await supabase
      .from("otp_verifications")
      .insert({
        phone,
        otp,
        expires_at: expiresAt,
      });

    if (dbError) {
      console.error("Database error:", dbError);
      return new Response(
        JSON.stringify({ error: "Failed to store OTP" }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    return new Response(
      JSON.stringify({ 
        success: true,
        message: `OTP sent via ${successChannels}`,
        channels: {
          sms: smsResult.success,
          whatsapp: whatsappResult.success
        }
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error: any) {
    console.error("Error in send-otp function:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);

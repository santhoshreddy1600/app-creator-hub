import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@4.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface NotificationRequest {
  planId: string;
  userName: string;
  userPhone: string;
  bhk: number;
  sqft: number;
  floors: number;
  facing: string;
  utrNumber: string;
  amount: number;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { planId, userName, userPhone, bhk, sqft, floors, facing, utrNumber, amount }: NotificationRequest = await req.json();
    
    console.log("Notification request received for plan:", planId);

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Fetch all admin users
    const { data: adminRoles, error: adminError } = await supabaseClient
      .from('user_roles')
      .select(`
        user_id,
        profiles (
          full_name,
          phone
        )
      `)
      .eq('role', 'admin');

    if (adminError) {
      console.error("Error fetching admins:", adminError);
      throw adminError;
    }

    if (!adminRoles || adminRoles.length === 0) {
      console.log("No admins found");
      return new Response(
        JSON.stringify({ success: true, message: "No admins to notify" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Found ${adminRoles.length} admin(s) to notify`);

    // Get admin user details including email
    const adminUserIds = adminRoles.map(role => role.user_id);
    const { data: adminUsers, error: userError } = await supabaseClient.auth.admin.listUsers();
    
    if (userError) {
      console.error("Error fetching admin user emails:", userError);
    }

    const adminEmails = adminUsers?.users
      ?.filter(user => adminUserIds.includes(user.id))
      .map(user => user.email)
      .filter(email => email) || [];

    console.log("Admin emails:", adminEmails);

    // Prepare notification message
    const message = `New UTR Request Submitted!

User: ${userName} (${userPhone})
Plan: ${bhk} BHK, ${sqft} sq ft, ${floors} floor(s), ${facing} facing
Amount: ₹${amount}
UTR Number: ${utrNumber}

Please review and approve at your admin panel.`;

    const htmlMessage = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">🏠 New UTR Request Submitted</h2>
        
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3 style="margin-top: 0;">User Details</h3>
          <p><strong>Name:</strong> ${userName}</p>
          <p><strong>Phone:</strong> ${userPhone}</p>
        </div>
        
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3 style="margin-top: 0;">Plan Details</h3>
          <p><strong>Configuration:</strong> ${bhk} BHK</p>
          <p><strong>Area:</strong> ${sqft} sq ft</p>
          <p><strong>Floors:</strong> ${floors}</p>
          <p><strong>Facing:</strong> ${facing}</p>
          <p><strong>Amount:</strong> ₹${amount}</p>
        </div>
        
        <div style="background-color: #dbeafe; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3 style="margin-top: 0; color: #1e40af;">Payment Details</h3>
          <p><strong>UTR Number:</strong> <code style="background-color: #fff; padding: 4px 8px; border-radius: 4px;">${utrNumber}</code></p>
        </div>
        
        <p style="margin-top: 30px; color: #6b7280;">
          Please log in to your admin panel to review and approve this request.
        </p>
      </div>
    `;

    // Send email notifications
    const emailPromises = adminEmails.map(async (email) => {
      if (!email) return { success: false, email: '', reason: 'no email' };
      
      try {
        const emailResponse = await resend.emails.send({
          from: "Property Plans <onboarding@resend.dev>",
          to: [email],
          subject: `New UTR Request - ${userName} (${bhk} BHK)`,
          html: htmlMessage,
        });
        console.log(`Email sent to ${email}:`, emailResponse);
        return { success: true, email, response: emailResponse };
      } catch (error) {
        console.error(`Error sending email to ${email}:`, error);
        return { success: false, email, error: error instanceof Error ? error.message : 'Unknown error' };
      }
    });

    // Send SMS notifications using Twilio
    const twilioAccountSid = Deno.env.get("TWILIO_ACCOUNT_SID");
    const twilioAuthToken = Deno.env.get("TWILIO_AUTH_TOKEN");
    const twilioPhoneNumber = Deno.env.get("TWILIO_PHONE_NUMBER");

    const smsPromises = adminRoles.map(async (role: any) => {
      const adminPhone = role.profiles?.phone;
      if (!adminPhone || !twilioAccountSid || !twilioAuthToken || !twilioPhoneNumber) {
        console.log(`Skipping SMS for admin (missing phone or Twilio config)`);
        return { success: false, reason: "missing config" };
      }

      try {
        const smsResponse = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twilioAccountSid}/Messages.json`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              Authorization: `Basic ${btoa(`${twilioAccountSid}:${twilioAuthToken}`)}`,
            },
            body: new URLSearchParams({
              To: `+91${adminPhone}`,
              From: twilioPhoneNumber,
              Body: message,
            }),
          }
        );

        if (!smsResponse.ok) {
          const errorText = await smsResponse.text();
          console.error(`Twilio SMS error for ${adminPhone}:`, errorText);
          return { success: false, phone: adminPhone, error: errorText };
        }

        const smsData = await smsResponse.json();
        console.log(`SMS sent to ${adminPhone}:`, smsData);
        return { success: true, phone: adminPhone, response: smsData };
      } catch (error) {
        console.error(`Error sending SMS to ${adminPhone}:`, error);
        return { success: false, phone: adminPhone, error: error instanceof Error ? error.message : 'Unknown error' };
      }
    });

    // Wait for all notifications to complete
    const [emailResults, smsResults] = await Promise.all([
      Promise.all(emailPromises),
      Promise.all(smsPromises),
    ]);

    console.log("Email results:", emailResults);
    console.log("SMS results:", smsResults);

    return new Response(
      JSON.stringify({ 
        success: true,
        emailResults,
        smsResults,
        message: "Notifications sent successfully"
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Error in notify-admin-utr function:", error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : "Unknown error" 
      }),
      { 
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" } 
      }
    );
  }
});
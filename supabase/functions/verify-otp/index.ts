import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface VerifyOTPRequest {
  phone: string;
  otp: string;
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { phone, otp }: VerifyOTPRequest = await req.json();
    console.log("Verifying OTP for phone:", phone);

    // Validate inputs
    if (!phone || !otp) {
      return new Response(
        JSON.stringify({ error: "Phone and OTP are required" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    if (!/^\d{6}$/.test(otp)) {
      return new Response(
        JSON.stringify({ error: "Invalid OTP format" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Find the most recent unverified OTP for this phone
    const { data: otpRecord, error: fetchError } = await supabase
      .from("otp_verifications")
      .select("*")
      .eq("phone", phone)
      .eq("verified", false)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (fetchError || !otpRecord) {
      console.error("OTP not found:", fetchError);
      return new Response(
        JSON.stringify({ error: "Invalid or expired OTP" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // Check if OTP has expired
    if (new Date(otpRecord.expires_at) < new Date()) {
      console.log("OTP expired");
      return new Response(
        JSON.stringify({ error: "OTP has expired" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // Check attempt limit (max 5 attempts)
    if (otpRecord.attempts >= 5) {
      console.log("Too many attempts");
      return new Response(
        JSON.stringify({ error: "Too many attempts. Please request a new OTP" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // Verify OTP
    if (otpRecord.otp !== otp) {
      // Increment attempt counter
      await supabase
        .from("otp_verifications")
        .update({ attempts: otpRecord.attempts + 1 })
        .eq("id", otpRecord.id);

      console.log("Invalid OTP");
      return new Response(
        JSON.stringify({ 
          error: "Invalid OTP",
          attemptsLeft: 5 - (otpRecord.attempts + 1)
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    console.log("OTP verified successfully");

    // Try to create user, if phone exists we'll handle it gracefully
    let userId: string;
    
    console.log("Attempting to create or retrieve user for phone:", phone);
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      phone,
      phone_confirm: true,
      user_metadata: { phone }
    });

    if (authError) {
      // If phone already exists, find the existing user
      if (authError.message.includes('already registered') || authError.code === 'phone_exists') {
        console.log("Phone already registered, finding existing user");
        
        // List users and find by phone
        const { data: { users }, error: listError } = await supabase.auth.admin.listUsers();
        
        if (listError) {
          console.error("Failed to list users:", listError);
          return new Response(
            JSON.stringify({ error: "Failed to retrieve user data" }),
            {
              status: 500,
              headers: { "Content-Type": "application/json", ...corsHeaders },
            }
          );
        }
        
        const existingUser = users.find(u => u.phone === phone);
        
        if (!existingUser) {
          console.error("User with phone exists but not found in list");
          return new Response(
            JSON.stringify({ error: "Authentication error. Please try again." }),
            {
              status: 500,
              headers: { "Content-Type": "application/json", ...corsHeaders },
            }
          );
        }
        
        userId = existingUser.id;
        console.log("Found existing user:", userId);
      } else {
        // Other auth errors
        console.error("Failed to create user:", authError);
        return new Response(
          JSON.stringify({ error: "Authentication failed: " + authError.message }),
          {
            status: 500,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          }
        );
      }
    } else {
      // New user created successfully
      userId = authData.user.id;
      console.log("Created new user:", userId);
    }

    // Generate access token for the user
    const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
      type: 'magiclink',
      email: `${phone.replace('+', '')}@phone.auth`,
      options: {
        redirectTo: `${Deno.env.get("SUPABASE_URL")}/auth/v1/verify`,
      }
    });

    if (linkError) {
      console.error("Failed to generate auth link:", linkError);
      return new Response(
        JSON.stringify({ error: "Session creation failed: " + linkError.message }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // Extract tokens from the generated link
    const url = new URL(linkData.properties.action_link);
    const access_token = url.searchParams.get('token');
    const refresh_token = url.searchParams.get('refresh_token');

    // Upsert profile (create or update)
    const { error: profileError } = await supabase
      .from('profiles')
      .upsert({
        id: userId,
        phone: phone,
      }, {
        onConflict: 'id'
      });

    if (profileError) {
      console.error("Profile upsert failed:", profileError);
      // Don't fail the whole request if profile creation fails
      // The auth part is more important
    }

    console.log("Session tokens generated successfully for user:", userId);

    // Mark OTP as verified only after everything succeeds
    const { error: updateError } = await supabase
      .from("otp_verifications")
      .update({ verified: true })
      .eq("id", otpRecord.id);

    if (updateError) {
      console.error("Failed to update OTP:", updateError);
      // Don't fail the request since auth succeeded
    }

    return new Response(
      JSON.stringify({ 
        success: true,
        access_token,
        refresh_token,
        message: "OTP verified successfully"
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error: any) {
    console.error("Error in verify-otp function:", error);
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

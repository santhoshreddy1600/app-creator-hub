import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { planId, sqft, bhk, facing, width, length, floors, floorConfigurations, vasthuConfig } = await req.json();

    console.log("Received request for home video generation:", { planId, sqft, bhk, facing, floors });

    // Validate input
    if (!planId || !sqft || !bhk || !facing) {
      return new Response(
        JSON.stringify({ error: "Missing required fields" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const RUNWAY_API_KEY = Deno.env.get("RUNWAY_API_KEY");
    if (!RUNWAY_API_KEY) {
      console.error("RUNWAY_API_KEY not configured");
      return new Response(
        JSON.stringify({ error: "Video generation service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get plan details from database
    const { data: planData, error: planError } = await supabase
      .from("architect_plans")
      .select("*")
      .eq("id", planId)
      .single();

    if (planError || !planData) {
      console.error("Error fetching plan:", planError);
      return new Response(
        JSON.stringify({ error: "Plan not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Build video prompt based on house specifications
    const totalSqft = sqft * floors;
    const facingDirection = facing.charAt(0).toUpperCase() + facing.slice(1);
    
    // Build room description based on BHK and floor configurations
    let roomDescription = `${bhk} bedrooms, living room, kitchen, ${Math.max(1, Math.ceil(bhk / 2))} bathrooms`;
    
    if (floorConfigurations && Array.isArray(floorConfigurations)) {
      const floorDetails = floorConfigurations.map((config: any, index: number) => {
        const floorName = index === 0 ? "ground floor" : `floor ${index + 1}`;
        if (config.purpose === "parking") {
          return `${floorName} with parking`;
        }
        return `${floorName} with ${config.bedrooms || 0} bedrooms`;
      }).join(", ");
      roomDescription += `. Layout: ${floorDetails}`;
    }

    // Vasthu elements
    let vasthuDescription = "";
    if (vasthuConfig && vasthuConfig.enabled) {
      vasthuDescription = ` The house follows Vasthu principles with entrance facing ${vasthuConfig.entrancePosition || facingDirection}.`;
    }

    // Create detailed prompt for home tour video
    const videoPrompt = `Cinematic 4K home tour video walkthrough of a beautiful modern Indian residential house. ${bhk} BHK home, ${totalSqft} square feet total area${floors > 1 ? ` spread across ${floors} floors` : ""}. ${facingDirection} facing property with ${roomDescription}.${vasthuDescription}

The video shows a smooth, professional real estate style walkthrough starting from the main entrance, moving through the living room, showcasing the kitchen, bedrooms with attached bathrooms, and any special features. Modern Indian architecture with clean lines, marble flooring, wooden accents, and contemporary furniture. Natural lighting through large windows, warm ambient lighting in evening shots. Professional camera movement with steady gimbal shots, slow revealing pans, and elegant transitions between rooms. High-end real estate promotional video quality.`;

    console.log("Video generation prompt:", videoPrompt);

    // Call Runway ML API for video generation
    console.log("Starting video generation with Runway ML...");
    
    const runwayResponse = await fetch("https://api.dev.runwayml.com/v1/text_to_video", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${RUNWAY_API_KEY}`,
        "Content-Type": "application/json",
        "X-Runway-Version": "2024-11-06",
      },
      body: JSON.stringify({
        model: "gen4_turbo",
        promptText: videoPrompt,
        duration: 10,
        ratio: "16:9",
      }),
    });

    if (!runwayResponse.ok) {
      const errorText = await runwayResponse.text();
      console.error("Runway ML API error:", runwayResponse.status, errorText);
      
      // Update plan with error status
      await supabase
        .from("architect_plans")
        .update({ 
          payment_status: "failed",
          ai_generated_file: JSON.stringify({ error: `Video generation failed: ${errorText}` })
        })
        .eq("id", planId);
      
      return new Response(
        JSON.stringify({ error: `Video generation failed: ${errorText}` }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const runwayData = await runwayResponse.json();
    console.log("Runway ML initial response:", JSON.stringify(runwayData));

    // Runway returns a task ID for async generation
    const taskId = runwayData.id;
    
    if (!taskId) {
      console.error("No task ID in response:", runwayData);
      return new Response(
        JSON.stringify({ error: "Invalid response from video service", details: runwayData }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Poll for video completion (with timeout)
    const maxAttempts = 120; // 10 minutes max (5 seconds * 120)
    let attempts = 0;
    let videoUrl = null;

    while (attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
      attempts++;

      console.log(`Polling video status (attempt ${attempts}/${maxAttempts})...`);

      const statusResponse = await fetch(`https://api.dev.runwayml.com/v1/tasks/${taskId}`, {
        headers: {
          "Authorization": `Bearer ${RUNWAY_API_KEY}`,
          "X-Runway-Version": "2024-11-06",
        },
      });

      if (!statusResponse.ok) {
        console.error("Status check failed:", statusResponse.status);
        continue;
      }

      const statusData = await statusResponse.json();
      console.log("Status response:", JSON.stringify(statusData));

      if (statusData.status === "SUCCEEDED") {
        videoUrl = statusData.output?.[0];
        break;
      } else if (statusData.status === "FAILED") {
        console.error("Video generation failed:", statusData);
        
        await supabase
          .from("architect_plans")
          .update({ 
            payment_status: "failed",
            ai_generated_file: JSON.stringify({ error: statusData.failure || "Video generation failed" })
          })
          .eq("id", planId);
        
        return new Response(
          JSON.stringify({ error: statusData.failure || "Video generation failed" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      // Continue polling for PENDING/RUNNING status
    }

    if (!videoUrl) {
      console.error("Video generation timed out");
      
      await supabase
        .from("architect_plans")
        .update({ 
          payment_status: "timeout",
          ai_generated_file: JSON.stringify({ error: "Video generation timed out", taskId })
        })
        .eq("id", planId);
      
      return new Response(
        JSON.stringify({ error: "Video generation timed out. Please try again.", taskId }),
        { status: 504, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update the plan with video URL
    await supabase
      .from("architect_plans")
      .update({ 
        payment_status: "completed",
        ai_generated_file: JSON.stringify({ 
          videoUrl: videoUrl,
          type: "home_video",
          taskId: taskId,
          generatedAt: new Date().toISOString()
        })
      })
      .eq("id", planId);

    console.log("Video generation completed successfully:", videoUrl);

    return new Response(
      JSON.stringify({ success: true, videoUrl }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: unknown) {
    console.error("Error in generate-home-video:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

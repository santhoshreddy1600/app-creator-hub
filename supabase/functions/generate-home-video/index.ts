import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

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

    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
    if (!GEMINI_API_KEY) {
      console.error("GEMINI_API_KEY not configured");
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

    // Create detailed prompt for complete home tour video - 5 minute walkthrough
    const videoPrompt = `Create a comprehensive 5-minute professional real estate walkthrough video of a modern ${bhk} BHK Indian home interior. ${totalSqft} square feet${floors > 1 ? ` across ${floors} floors` : ""}. ${facingDirection} facing.${vasthuDescription}

COMPLETE HOME TOUR SEQUENCE (spend adequate time in each room):

1. ENTRANCE & FOYER (30 seconds): Start at the main entrance door, walk into entrance foyer/hallway with shoe rack, decorative elements.

2. LIVING ROOM (60 seconds): Walk through spacious living room with comfortable sofa set, center table, TV unit with television, decorative wall art, large windows with curtains allowing natural light.

3. DINING AREA (45 seconds): Move to dining space with dining table and chairs, pendant lights, wall decor.

4. KITCHEN (60 seconds): Tour the separate modular kitchen area with L-shaped or U-shaped countertops, cabinets, chimney, gas stove, refrigerator space, sink with fittings, tile backsplash. Kitchen is a separate dedicated space.

5. MASTER BEDROOM (60 seconds): Walk through master bedroom with king-size bed, wardrobe with mirror, bedside tables, dressing area, AC unit, window with view.

${bhk > 1 ? `6. ADDITIONAL BEDROOMS (${(bhk - 1) * 45} seconds): Tour ${bhk - 1} more bedrooms, each with bed, wardrobe, study desk, windows.

7. BATHROOMS (45 seconds): Show attached bathrooms with modern fittings, tiles, shower area, vanity, mirror, geyser.` : `6. BATHROOM (45 seconds): Show bathroom with modern fittings, tiles, shower area, vanity, mirror.`}

${floors > 1 ? `8. STAIRCASE & UPPER FLOORS (60 seconds): Walk up staircase with railing, show upper floor layout and rooms.` : ""}

Features throughout: Polished vitrified tile flooring, painted walls in elegant neutral colors, false ceiling with recessed lights, ceiling fans, large windows with natural light. Smooth cinematic camera movement walking through each room. Realistic fully furnished Indian home interior. Professional real estate video quality with proper lighting.`;

    console.log("Video generation prompt:", videoPrompt);

    // Call Google Veo 3.1 API for video generation with extended duration
    console.log("Starting video generation with Google Veo 3.1 (5 minute video)...");
    
    const veoResponse = await fetch(
      `${GEMINI_BASE_URL}/models/veo-3.1-generate-preview:predictLongRunning`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": GEMINI_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          instances: [{ prompt: videoPrompt }],
          parameters: {
            aspectRatio: "16:9",
            sampleCount: 1,
            durationSeconds: 300, // 5 minutes max
          },
        }),
      }
    );

    if (!veoResponse.ok) {
      const errorText = await veoResponse.text();
      console.error("Veo 3.1 API error:", veoResponse.status, errorText);
      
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

    const veoData = await veoResponse.json();
    console.log("Veo 3.1 initial response:", JSON.stringify(veoData));

    // Veo 3.1 returns an operation name for async generation
    const operationName = veoData.name;
    
    if (!operationName) {
      console.error("No operation name in response:", veoData);
      return new Response(
        JSON.stringify({ error: "Invalid response from video service", details: veoData }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Poll for video completion (with extended timeout for 5-min videos)
    const maxAttempts = 180; // 15 minutes max (5 seconds * 180) for longer video generation
    let attempts = 0;
    let googleVideoUrl = null;

    while (attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
      attempts++;

      console.log(`Polling video status (attempt ${attempts}/${maxAttempts})...`);

      const statusResponse = await fetch(
        `${GEMINI_BASE_URL}/${operationName}`,
        {
          headers: {
            "x-goog-api-key": GEMINI_API_KEY,
          },
        }
      );

      if (!statusResponse.ok) {
        console.error("Status check failed:", statusResponse.status);
        continue;
      }

      const statusData = await statusResponse.json();
      console.log("Status response:", JSON.stringify(statusData));

      if (statusData.done === true) {
        // Video generation completed
        const generatedSamples = statusData.response?.generateVideoResponse?.generatedSamples;
        
        if (generatedSamples && generatedSamples.length > 0) {
          googleVideoUrl = generatedSamples[0].video?.uri;
          console.log("Google video URL found:", googleVideoUrl);
          break;
        } else if (statusData.error) {
          console.error("Video generation failed:", statusData.error);
          
          await supabase
            .from("architect_plans")
            .update({ 
              payment_status: "failed",
              ai_generated_file: JSON.stringify({ error: statusData.error.message || "Video generation failed" })
            })
            .eq("id", planId);
          
          return new Response(
            JSON.stringify({ error: statusData.error.message || "Video generation failed" }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }
      // Continue polling if not done
    }

    if (!googleVideoUrl) {
      console.error("Video generation timed out");
      
      await supabase
        .from("architect_plans")
        .update({ 
          payment_status: "timeout",
          ai_generated_file: JSON.stringify({ error: "Video generation timed out", operationName })
        })
        .eq("id", planId);
      
      return new Response(
        JSON.stringify({ error: "Video generation timed out. Please try again.", operationName }),
        { status: 504, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Download the video from Google (requires API key authentication)
    console.log("Downloading video from Google...");
    const videoDownloadResponse = await fetch(googleVideoUrl, {
      headers: {
        "x-goog-api-key": GEMINI_API_KEY,
      },
    });

    if (!videoDownloadResponse.ok) {
      console.error("Failed to download video:", videoDownloadResponse.status);
      
      await supabase
        .from("architect_plans")
        .update({ 
          payment_status: "failed",
          ai_generated_file: JSON.stringify({ error: "Failed to download generated video" })
        })
        .eq("id", planId);
      
      return new Response(
        JSON.stringify({ error: "Failed to download generated video" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const videoBlob = await videoDownloadResponse.blob();
    console.log("Video downloaded, size:", videoBlob.size, "bytes");

    // Upload to Supabase storage (home-videos bucket)
    const fileName = `${planId}-${Date.now()}.mp4`;
    
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from("home-videos")
      .upload(fileName, videoBlob, {
        contentType: "video/mp4",
        upsert: true,
      });

    if (uploadError) {
      console.error("Failed to upload video to storage:", uploadError);
      
      await supabase
        .from("architect_plans")
        .update({ 
          payment_status: "failed",
          ai_generated_file: JSON.stringify({ error: "Failed to store generated video" })
        })
        .eq("id", planId);
      
      return new Response(
        JSON.stringify({ error: "Failed to store generated video" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get public URL for the uploaded video
    const { data: publicUrlData } = supabase.storage
      .from("home-videos")
      .getPublicUrl(fileName);

    const publicVideoUrl = publicUrlData.publicUrl;
    console.log("Video uploaded to storage:", publicVideoUrl);

    // Update the plan with public video URL
    await supabase
      .from("architect_plans")
      .update({ 
        payment_status: "completed",
        ai_generated_file: JSON.stringify({ 
          videoUrl: publicVideoUrl,
          type: "home_video",
          operationName: operationName,
          generatedAt: new Date().toISOString()
        })
      })
      .eq("id", planId);

    console.log("Video generation completed successfully:", publicVideoUrl);

    return new Response(
      JSON.stringify({ success: true, videoUrl: publicVideoUrl }),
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

import torch
from torch import nn
from transformers import T5EncoderModel


class Controller(nn.Module):
    """One closed-vocabulary prediction per clause. Numbers bypass this network."""
    def __init__(self, encoder, classes):
        super().__init__()
        self.encoder = encoder
        self.head = nn.Sequential(nn.LayerNorm(encoder.config.d_model), nn.Dropout(.1),
                                  nn.Linear(encoder.config.d_model, classes))

    def forward(self, input_ids, attention_mask):
        hidden = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        mask = attention_mask.unsqueeze(-1).float()
        return self.head((hidden * mask).sum(1) / mask.sum(1).clamp_min(1))
